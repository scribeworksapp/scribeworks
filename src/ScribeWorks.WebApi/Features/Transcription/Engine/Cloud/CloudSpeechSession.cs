using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Corrections.Export;

namespace ScribeWorks.WebApi.Features.Transcription.Engine.Cloud;

// One phrase per request: POST {base}/audio/transcriptions as multipart (a 16-bit 16 kHz mono WAV, the model, the language when
// known, response_format=json). A server error, a timeout or a dropped connection is tried once more; a refusal is not. Every
// failure leaves as a TranscriptionFailedException whose Reason is ours, never the provider's words. Logs carry the host, the
// model, the kind of failure and the HTTP status only: no key, no audio, no text, none of the provider's words.
public sealed class CloudSpeechSession(CloudSpeechEndpoint endpoint, IHttpClientFactory clients, TimeProvider clock, ILogger logger) : ISpeechSession
{
    private static readonly TimeSpan REQUEST_LIMIT = TimeSpan.FromMinutes(2);

    private static readonly char[] SUBTAG_SEPARATORS = ['-', '_'];

    private readonly object _lock = new();
    private long _audioMs;
    private int _phrases;
    private int _pricedPhrases;
    private decimal _cost;

    public string EngineLabel => $"{endpoint.ProviderName} · {endpoint.ModelId}";

    public SpeechUsage Usage
    {
        get
        {
            lock (_lock)
            {
                return _phrases > 0 && _pricedPhrases == _phrases
                    ? new SpeechUsage(_audioMs, _cost, CostSource.Reported)
                    : new SpeechUsage(_audioMs, null, CostSource.Unknown);
            }
        }
    }

    public async Task<PhraseText> TranscribeAsync(float[] samples16k, IReadOnlyList<string> languageCodes, CancellationToken cancellationToken)
    {
        var language = LanguageFor(languageCodes);
        var wav = WavClip.From(samples16k);
        TranscriptionFailedException? last = null;
        for (var attempt = 0; attempt < 2; attempt++)
        {
            try
            {
                var (text, cost) = await SendAsync(wav, language, cancellationToken);
                Add(samples16k.Length, cost);
                return new PhraseText(text, language);
            }
            catch (TranscriptionFailedException failure) when (failure.Retryable)
            {
                last = failure;
            }
        }

        throw last!;
    }

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;

    // The endpoint takes two-letter codes and refuses anything else, so "en-GB" goes as "en" and a longer code is passed over. With
    // none left the provider detects the language.
    private static string? LanguageFor(IReadOnlyList<string> codes)
        => codes.Select(code => code.Trim().Split(SUBTAG_SEPARATORS)[0].ToLowerInvariant()).FirstOrDefault(code => code.Length == 2 && code.All(char.IsAsciiLetterLower));

    private void Add(int samples, decimal? cost)
    {
        lock (_lock)
        {
            _audioMs += samples * 1000L / WavClip.SAMPLE_RATE;
            _phrases++;
            if (cost is { } value)
            {
                _pricedPhrases++;
                _cost += value;
            }
        }
    }

    private async Task<(string Text, decimal? Cost)> SendAsync(byte[] wav, string? language, CancellationToken cancellationToken)
    {
        using var request = NewRequest(wav, language);
        using var limit = new CancellationTokenSource(REQUEST_LIMIT, clock);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, limit.Token);
        try
        {
            using var client = clients.CreateClient(SpeechClientSetup.HTTP_CLIENT_NAME);
            using var response = await client.SendAsync(request, linked.Token);
            if (!response.IsSuccessStatusCode)
            {
                throw Refused(response.StatusCode);
            }

            var json = await response.Content.ReadFromJsonAsync<JsonNode>(linked.Token);
            return Read(json);
        }
        catch (OperationCanceledException) when (limit.IsCancellationRequested && !cancellationToken.IsCancellationRequested)
        {
            throw Fail("TimedOut", "The cloud provider took too long to answer.", true);
        }
        catch (HttpRequestException)
        {
            throw Fail("Unreachable", "The cloud provider could not be reached.", true);
        }
        catch (JsonException)
        {
            throw Fail("BadResponse", "The cloud provider answered in a form this server can't read.", false);
        }
    }

    private HttpRequestMessage NewRequest(byte[] wav, string? language)
    {
        var file = new ByteArrayContent(wav);
        file.Headers.ContentType = new MediaTypeHeaderValue("audio/wav");
        var form = new MultipartFormDataContent
        {
            { file, "file", "phrase.wav" },
            { new StringContent(endpoint.ModelId), "model" },
            { new StringContent("json"), "response_format" },
        };
        if (!string.IsNullOrEmpty(language))
        {
            form.Add(new StringContent(language), "language");
        }

        if (endpoint.IsOpenRouter && endpoint.DenyDataCollection)
        {
            // OpenRouter takes its provider options on a multipart request as a JSON-encoded string field.
            var provider = new JsonObject { ["zdr"] = true, ["data_collection"] = "deny" };
            form.Add(new StringContent(provider.ToJsonString()), "provider");
        }

        QuoteNames(form);
        var request = new HttpRequestMessage(HttpMethod.Post, endpoint.Url) { Content = form };
        if (!string.IsNullOrEmpty(endpoint.ApiKey))
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", endpoint.ApiKey);
        }

        return request;
    }

    // .NET writes name=file; filename=phrase.wav; filename*=utf-8''phrase.wav. OpenRouter's multipart parser answers that with 400
    // "Invalid multipart/form-data body" and takes name="file"; filename="phrase.wav". Quoted names are valid multipart everywhere.
    private static void QuoteNames(MultipartFormDataContent form)
    {
        foreach (var part in form)
        {
            var disposition = part.Headers.ContentDisposition!;
            disposition.Name = $"\"{disposition.Name}\"";
            if (disposition.FileName is { } fileName)
            {
                disposition.FileName = $"\"{fileName}\"";
            }

            disposition.FileNameStar = null;
        }
    }

    private (string Text, decimal? Cost) Read(JsonNode? json)
    {
        if (json is not JsonObject reply || reply["text"] is not JsonValue text || !text.TryGetValue<string>(out var value))
        {
            throw Fail("BadResponse", "The cloud provider answered in a form this server can't read.", false);
        }

        var cost = reply["usage"] is JsonObject usage && usage["cost"] is JsonValue c && c.TryGetValue<decimal>(out var reported) ? reported : (decimal?)null;
        return (value.Trim(), cost);
    }

    private TranscriptionFailedException Refused(HttpStatusCode status) => status switch
    {
        HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden => Fail("Unauthorized", "The cloud provider refused the key.", false, status),
        HttpStatusCode.PaymentRequired => Fail("NoCredit", "The cloud provider says the account has no credit left.", false, status),
        HttpStatusCode.NotFound => Fail("ModelNotFound", "The cloud provider has no speech model with this name.", false, status),
        HttpStatusCode.TooManyRequests => Fail("RateLimited", "The cloud provider says there are too many requests.", false, status),
        >= HttpStatusCode.MultipleChoices and < HttpStatusCode.BadRequest => Fail("Redirected", "The cloud provider's address points somewhere else. An admin has to correct it.", false, status),
        >= HttpStatusCode.InternalServerError => Fail("ServerError", "The cloud provider had an error of its own.", true, status),
        _ => Fail("Rejected", "The cloud provider turned the audio down.", false, status),
    };

    private TranscriptionFailedException Fail(string kind, string reason, bool retryable, HttpStatusCode? status = null)
    {
        if (status is { } code)
        {
            logger.LogWarning("A cloud speech call failed: {Kind} at {Host} with model {Model}, HTTP {Status}", kind, endpoint.Host, endpoint.ModelId, (int)code);
        }
        else
        {
            logger.LogWarning("A cloud speech call failed: {Kind} at {Host} with model {Model}", kind, endpoint.Host, endpoint.ModelId);
        }

        return new TranscriptionFailedException(reason, retryable);
    }
}
