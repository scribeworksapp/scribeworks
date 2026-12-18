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

// Asks a provider which speech models it has, over the named client "llm". OpenRouter has a list of its own; every other provider
// lists all its models, and the ones whose names say speech are kept. What comes back is not trusted: a body that isn't a list, a
// huge one, ids that repeat or are too long for a row, a price that makes no sense, an error status and a timeout each end in a
// BadRequestException whose message tells the admin what happened, or in a shorter list. The provider's own words and the key are
// never repeated.
[RegisterPerRequest]
public sealed class CloudSpeechModelLists(IHttpClientFactory clients, TimeProvider clock)
{
    public const int MAX_MODELS = 500;

    private const int MAX_BYTES = 4_000_000;
    private const int MAX_HOSTS = 3;
    private const int MAX_HOST_LENGTH = 40;
    private const decimal MAX_PER_SECOND = 1_000m;
    private static readonly TimeSpan LIMIT = TimeSpan.FromSeconds(30);
    private static readonly string[] SpeechWords = ["whisper", "transcribe", "asr", "speech", "parakeet"];
    private static readonly string[] PriceNames = ["per_second", "second", "seconds", "audio_second", "audio"];

    public async Task<IReadOnlyList<ListedSpeechModel>> ListAsync(ProviderRecord provider, CancellationToken cancellationToken)
    {
        var openRouter = provider.Kind == ProviderKind.OpenRouter;
        var path = openRouter ? "audio/transcriptions/models" : "models";
        var root = await GetAsync(provider, $"{ProviderUrls.OpenAiBase(provider.BaseUrl.TrimEnd('/'))}/{path}", cancellationToken);
        if (root is not JsonObject body || body["data"] is not JsonArray data)
        {
            throw new BadRequestException($"{provider.Name} didn't give a list of models. Check its address.");
        }

        var seen = new HashSet<string>(StringComparer.Ordinal);
        var models = new List<ListedSpeechModel>();
        foreach (var item in data)
        {
            if (item is JsonObject entry && Text(entry["id"]) is { } id && IsUsableId(id) && (openRouter || LooksLikeSpeech(id)) && seen.Add(id))
            {
                models.Add(new ListedSpeechModel(
                    id,
                    Truncate(Text(entry["name"]) ?? id, SpeechModelOffer.LABEL_MAX),
                    openRouter ? PriceOf(entry["pricing"]) : null,
                    openRouter ? HostsOf(entry["providers"]) : []));
                if (models.Count >= MAX_MODELS)
                {
                    break;
                }
            }
        }

        return [.. models.OrderBy(m => m.Id, StringComparer.Ordinal)];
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
            return JsonNode.Parse(await response.Content.ReadAsStringAsync(linked.Token));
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

    // OpenRouter's price is per second of audio, as a number or a string; the admin reads it per hour. No usable price is no label.
    private static string? PriceOf(JsonNode? pricing)
    {
        var node = pricing is JsonObject prices ? PriceNames.Select(name => prices[name]).FirstOrDefault(n => n is not null) : pricing;
        if (node is not JsonValue value)
        {
            return null;
        }

        var perSecond = PerSecond(value);
        return perSecond is >= 0 and <= MAX_PER_SECOND ? CloudSpeechLabels.PerHour(perSecond.Value) : null;
    }

    private static decimal? PerSecond(JsonValue value)
    {
        if (value.TryGetValue<decimal>(out var number))
        {
            return number;
        }

        return value.TryGetValue<string>(out var text) && decimal.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var parsed) ? parsed : null;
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
            var name = item is JsonObject entry ? Text(entry["name"]) : Text(item);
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

    private static string? Text(JsonNode? node)
        => node is JsonValue value && value.TryGetValue<string>(out var text) && !string.IsNullOrWhiteSpace(text) ? text.Trim() : null;

    private static string Truncate(string text, int max) => text.Length <= max ? text : text[..max];
}
