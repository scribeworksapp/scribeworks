using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Nodes;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Transcription.Admin.Cloud;

// Asks a provider which speech models it has, over the named client "llm". OpenRouter has a list of speech models, which names the
// companies behind each one but no price; the prices are in its general list. Every other provider lists
// all its models, and the ones whose names say speech are kept. What comes back is not trusted: a body that isn't a list, a huge one,
// ids that repeat or are too long for a row, a price that makes no sense, an error status and a timeout each end in a
// BadRequestException whose message tells the admin what happened, or in a shorter list. The provider's own words and the key are
// never repeated.
[RegisterPerRequest]
public sealed class CloudSpeechModelLists(IHttpClientFactory clients, TimeProvider clock)
{
    public const int MAX_MODELS = 500;

    private const int MAX_BYTES = 4_000_000;
    private const int MAX_HOSTS = 3;
    private const int MAX_HOST_LENGTH = 40;
    // $18 an hour. OpenRouter doesn't say what a price is per, and a few of its models give one per hour or per minute in the field
    // the others use for seconds. A price this high is one of those, and no price is better than a wrong one.
    private const decimal MAX_PER_SECOND = 0.005m;
    private const string SPEECH_LIST = "audio/transcriptions/models";
    private const string PRICE_LIST = "models?output_modalities=transcription";
    private static readonly TimeSpan LIMIT = TimeSpan.FromSeconds(30);
    private static readonly string[] SpeechWords = ["whisper", "transcribe", "asr", "speech", "parakeet"];
    private static readonly JsonDocumentOptions ParseOptions = new() { AllowDuplicateProperties = false };

    public async Task<IReadOnlyList<ListedSpeechModel>> ListAsync(ProviderRecord provider, CancellationToken cancellationToken)
    {
        var openRouter = provider.Kind == ProviderKind.OpenRouter;
        var listed = await EntriesAsync(provider, openRouter ? SPEECH_LIST : "models", cancellationToken);
        var prices = openRouter ? await PricesAsync(provider, cancellationToken) : [];

        var seen = new HashSet<string>(StringComparer.Ordinal);
        var models = new List<ListedSpeechModel>();
        foreach (var entry in listed)
        {
            if (Text(entry["id"]) is { } id && IsUsableId(id) && (openRouter || LooksLikeSpeech(id)) && seen.Add(id))
            {
                models.Add(new ListedSpeechModel(id, LabelOf(entry["name"]) ?? id, prices.GetValueOrDefault(id), openRouter ? HostsOf(entry["endpoints"]) : []));
                if (models.Count >= MAX_MODELS)
                {
                    break;
                }
            }
        }

        return [.. models.OrderBy(m => m.Id, StringComparer.Ordinal)];
    }

    // The prices are an extra: without them the models are still worth listing.
    private async Task<Dictionary<string, string>> PricesAsync(ProviderRecord provider, CancellationToken cancellationToken)
    {
        var labels = new Dictionary<string, string>(StringComparer.Ordinal);
        try
        {
            foreach (var entry in await EntriesAsync(provider, PRICE_LIST, cancellationToken))
            {
                if (Text(entry["id"]) is { } id && PriceOf(entry["pricing"]) is { } label)
                {
                    labels.TryAdd(id, label);
                }
            }
        }
        catch (BadRequestException)
        {
            labels.Clear();
        }

        return labels;
    }

    private async Task<IReadOnlyList<JsonObject>> EntriesAsync(ProviderRecord provider, string path, CancellationToken cancellationToken)
    {
        var baseUrl = ProviderUrls.Clean(provider.BaseUrl) ?? throw new BadRequestException($"{provider.Name} has no usable address.");
        var root = await GetAsync(provider, $"{ProviderUrls.OpenAiBase(baseUrl)}/{path}", cancellationToken);
        return root is JsonObject body && body["data"] is JsonArray data
            ? [.. data.OfType<JsonObject>()]
            : throw new BadRequestException($"{provider.Name} didn't give a list of models. Check its address.");
    }

    private async Task<JsonNode?> GetAsync(ProviderRecord provider, string url, CancellationToken cancellationToken)
    {
        using var limit = new CancellationTokenSource(LIMIT, clock);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, limit.Token);
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, url);
            if (!string.IsNullOrEmpty(provider.ApiKey))
            {
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", provider.ApiKey);
            }

            using var client = clients.CreateClient(LlmClientSetup.HTTP_CLIENT_NAME);
            using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, linked.Token);
            if (!response.IsSuccessStatusCode)
            {
                throw new BadRequestException(response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden
                    ? $"{provider.Name} refused the key."
                    : $"{provider.Name} answered {(int)response.StatusCode}.");
            }

            await response.Content.LoadIntoBufferAsync(MAX_BYTES, linked.Token);
            // The bytes are read as JSON whatever charset the answer claims. A name given twice is refused here; JsonNode would
            // otherwise throw about it later, when the object is first read.
            await using var stream = await response.Content.ReadAsStreamAsync(linked.Token);
            return await JsonNode.ParseAsync(stream, null, ParseOptions, linked.Token);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw new BadRequestException($"{provider.Name} didn't answer in time.");
        }
        catch (HttpRequestException)
        {
            throw new BadRequestException($"{provider.Name} could not be reached, or its list was too long.");
        }
        catch (JsonException)
        {
            throw new BadRequestException($"{provider.Name} didn't answer with JSON.");
        }
    }

    private static bool LooksLikeSpeech(string id) => SpeechWords.Any(word => id.Contains(word, StringComparison.OrdinalIgnoreCase));

    // An id goes into a row and a ref, so it must fit and be plain text.
    private static bool IsUsableId(string id) => id.Length <= SpeechModelOffer.MODEL_ID_MAX && !id.Any(char.IsControl);

    // "prompt" is the price per second of audio, as a string; the admin reads it per hour. A model that also charges for what it writes
    // ("completion") is priced by the token, which says nothing about an hour of audio.
    private static string? PriceOf(JsonNode? node)
        => node is JsonObject pricing && Amount(pricing["completion"]) is null or 0 && Amount(pricing["prompt"]) is >= 0 and <= MAX_PER_SECOND and var perSecond
            ? CloudSpeechLabels.PerHour(perSecond)
            : null;

    private static decimal? Amount(JsonNode? node)
    {
        if (node is JsonValue value && value.TryGetValue<decimal>(out var number))
        {
            return number;
        }

        return decimal.TryParse(Text(node), NumberStyles.Float, CultureInfo.InvariantCulture, out var parsed) ? parsed : null;
    }

    private static List<string> HostsOf(JsonNode? node)
    {
        var hosts = new List<string>();
        if (node is not JsonArray list)
        {
            return hosts;
        }

        foreach (var item in list)
        {
            var name = item is JsonObject entry ? Text(entry["provider_name"]) : null;
            if (name is { Length: <= MAX_HOST_LENGTH } && !name.Any(char.IsControl) && !hosts.Contains(name))
            {
                hosts.Add(name);
            }

            if (hosts.Count >= MAX_HOSTS)
            {
                break;
            }
        }

        return hosts;
    }

    // Plain text that fits its column, cut between characters and not through one.
    private static string? LabelOf(JsonNode? node)
    {
        if (Text(node) is not { } text || text.Any(char.IsControl))
        {
            return null;
        }

        if (text.Length <= SpeechModelOffer.LABEL_MAX)
        {
            return text;
        }

        return text[..(char.IsHighSurrogate(text[SpeechModelOffer.LABEL_MAX - 1]) ? SpeechModelOffer.LABEL_MAX - 1 : SpeechModelOffer.LABEL_MAX)];
    }

    private static string? Text(JsonNode? node)
    {
        try
        {
            return node is JsonValue value && value.TryGetValue<string>(out var text) && !string.IsNullOrWhiteSpace(text) ? text.Trim() : null;
        }
        catch (InvalidOperationException)
        {
            // Half of a surrogate pair on its own: valid JSON, but not text.
            return null;
        }
    }
}
