using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Summaries.Llm;

// Talks to the one OpenAI-compatible endpoint over the named client "llm": POST {base}/chat/completions and GET {base}/models,
// with the key as a bearer token when there is one. Every failure leaves as an LlmFailureException whose words are safe to
// show: they name the host and the problem, never the key, the transcript or the provider's reply. Logs carry the host, the
// model and the kind only.
[RegisterSingleton(For = typeof(ILlmClient))]
public sealed class OpenAiCompatibleClient(IHttpClientFactory clients, TimeProvider clock, ILogger<OpenAiCompatibleClient> logger) : ILlmClient
{
    public async Task<LlmReply> CompleteAsync(LlmEndpoint endpoint, IReadOnlyList<LlmMessage> messages, CancellationToken cancellationToken)
    {
        var body = new JsonObject
        {
            ["model"] = endpoint.Model,
            ["stream"] = false,
            ["messages"] = new JsonArray([.. messages.Select(m => (JsonNode)new JsonObject
            {
                ["role"] = m.Role.ToString().ToLowerInvariant(),
                ["content"] = m.Content,
            })]),
        };
        if (endpoint.IsOpenRouter)
        {
            // OpenRouter reports tokens and cost in the reply when asked, and can be told to use only hosts that keep no data.
            body["usage"] = new JsonObject { ["include"] = true };
            if (endpoint.DenyDataCollection)
            {
                body["provider"] = new JsonObject { ["data_collection"] = "deny", ["zdr"] = true };
            }
        }
        using var request = NewRequest(endpoint, HttpMethod.Post, "chat/completions");
        request.Content = JsonContent.Create(body);

        var json = await SendAsync(endpoint, request, cancellationToken, isModelCall: true);
        var content = json?["choices"]?[0]?["message"]?["content"];
        if (content is not JsonValue value || !value.TryGetValue<string>(out var text))
        {
            throw Fail(endpoint, LlmFailureKind.BadResponse, $"{endpoint.Host} answered, but not in the form a chat model should. Check that the base URL ends in /v1 or the like.");
        }
        return new LlmReply(text, ReadUsage(json));
    }

    // OpenRouter takes the clip as base64 in JSON at {base}/audio/transcriptions and can be told to use only hosts that keep no
    // audio. Any other endpoint gets OpenAI's multipart form (file, model, response_format) at the same path.
    public async Task<LlmTranscript> TranscribeAsync(LlmEndpoint endpoint, ReadOnlyMemory<byte> wav, string? language, CancellationToken cancellationToken)
    {
        using var request = NewRequest(endpoint, HttpMethod.Post, "audio/transcriptions");
        if (endpoint.IsOpenRouter)
        {
            var body = new JsonObject
            {
                ["model"] = endpoint.Model,
                ["input_audio"] = new JsonObject { ["data"] = Convert.ToBase64String(wav.Span), ["format"] = "wav" },
                ["response_format"] = "verbose_json",
            };
            if (!string.IsNullOrEmpty(language))
            {
                body["language"] = language;
            }

            if (endpoint.DenyDataCollection)
            {
                body["provider"] = new JsonObject { ["data_collection"] = "deny" };
            }

            request.Content = JsonContent.Create(body);
        }
        else
        {
            var form = new MultipartFormDataContent
            {
                { new StringContent(endpoint.Model), "model" },
                { new StringContent("verbose_json"), "response_format" },
            };
            if (!string.IsNullOrEmpty(language))
            {
                form.Add(new StringContent(language), "language");
            }

            var file = new ByteArrayContent(wav.ToArray());
            file.Headers.ContentType = new MediaTypeHeaderValue("audio/wav");
            form.Add(file, "file", "audio.wav");
            request.Content = form;
        }

        var json = await SendAsync(endpoint, request, cancellationToken, isModelCall: true);
        if (json?["text"] is not JsonValue text || !text.TryGetValue<string>(out var heard))
        {
            throw Fail(endpoint, LlmFailureKind.BadResponse, $"{endpoint.Host} answered, but not in the form a speech model should. Check that the base URL ends in /v1 or the like.");
        }

        var said = json["language"] is JsonValue lang && lang.TryGetValue<string>(out var name) ? name : null;
        return new LlmTranscript(heard.Trim(), said, ReadUsage(json));
    }

    private static LlmUsage ReadUsage(JsonNode? json)
    {
        var usage = json?["usage"];
        return new LlmUsage(Count(usage?["prompt_tokens"]), Count(usage?["completion_tokens"]), Cost(usage?["cost"]));
    }

    private static int Count(JsonNode? node) => node is JsonValue value && value.TryGetValue<int>(out var count) ? count : 0;

    private static decimal? Cost(JsonNode? node) => node is JsonValue value && value.TryGetValue<decimal>(out var cost) ? cost : null;

    public async Task<IReadOnlyList<string>> ListModelsAsync(LlmEndpoint endpoint, CancellationToken cancellationToken)
    {
        using var request = NewRequest(endpoint, HttpMethod.Get, "models");

        var json = await SendAsync(endpoint, request, cancellationToken, isModelCall: false);
        if (json?["data"] is not JsonArray data)
        {
            throw Fail(endpoint, LlmFailureKind.BadResponse, $"{endpoint.Host} didn't give a list of models. Check the base URL.");
        }
        return [.. data.Select(item => item?["id"] is JsonValue id && id.TryGetValue<string>(out var name) ? name : null).OfType<string>()];
    }

    private static HttpRequestMessage NewRequest(LlmEndpoint endpoint, HttpMethod method, string path)
    {
        var request = new HttpRequestMessage(method, $"{endpoint.BaseUrl.TrimEnd('/')}/{path}");
        if (!string.IsNullOrEmpty(endpoint.ApiKey))
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", endpoint.ApiKey);
        }
        return request;
    }

    private async Task<JsonNode?> SendAsync(LlmEndpoint endpoint, HttpRequestMessage request, CancellationToken cancellationToken, bool isModelCall)
    {
        // The limit is per request and covers reading the answer too; the caller's token (shutdown) is not a timeout.
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(endpoint.RequestTimeoutSeconds), clock);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, limit.Token);
        try
        {
            using var client = clients.CreateClient(LlmClientSetup.HTTP_CLIENT_NAME);
            using var response = await client.SendAsync(request, linked.Token);
            if (!response.IsSuccessStatusCode)
            {
                throw await FailureOfAsync(endpoint, response, isModelCall, linked.Token);
            }
            return await response.Content.ReadFromJsonAsync<JsonNode>(linked.Token);
        }
        catch (OperationCanceledException) when (limit.IsCancellationRequested && !cancellationToken.IsCancellationRequested)
        {
            throw Fail(endpoint, LlmFailureKind.TimedOut, $"{endpoint.Host} didn't answer within {Describe(endpoint.RequestTimeoutSeconds)}.");
        }
        catch (HttpRequestException)
        {
            throw Fail(endpoint, LlmFailureKind.Unreachable, $"{endpoint.Host} didn't answer. Check the base URL and that the server is running.");
        }
        catch (JsonException)
        {
            throw Fail(endpoint, LlmFailureKind.BadResponse, $"{endpoint.Host} answered, but not with JSON. Check the base URL.");
        }
    }

    // "5 minutes" for whole minutes, otherwise "90 seconds".
    private static string Describe(int seconds)
    {
        if (seconds % 60 != 0)
        {
            return $"{seconds} seconds";
        }
        var minutes = seconds / 60;
        return minutes == 1 ? "1 minute" : $"{minutes} minutes";
    }

    private async Task<LlmFailureException> FailureOfAsync(LlmEndpoint endpoint, HttpResponseMessage response, bool isModelCall, CancellationToken cancellationToken)
    {
        var host = endpoint.Host;
        var status = response.StatusCode;
        if (status is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
        {
            return Fail(endpoint, LlmFailureKind.Unauthorized, $"{host} turned down the API key. Check it, or replace it with a new one.");
        }
        if (status == HttpStatusCode.PaymentRequired)
        {
            return Fail(endpoint, LlmFailureKind.NoCredit, $"{host} says the account has no credit left.");
        }
        if (status == HttpStatusCode.NotFound && isModelCall)
        {
            return Fail(endpoint, LlmFailureKind.ModelNotFound, $"{host} has no model called {endpoint.Model}.");
        }
        if (status == HttpStatusCode.TooManyRequests)
        {
            return Fail(endpoint, LlmFailureKind.RateLimited, $"{host} says there are too many requests. It will be tried again later.");
        }
        if ((int)status >= 500)
        {
            return Fail(endpoint, LlmFailureKind.ServerError, $"{host} had an error of its own ({(int)status}).");
        }
        if (status == HttpStatusCode.BadRequest && isModelCall && await SaysContextTooLongAsync(response, cancellationToken))
        {
            return Fail(endpoint, LlmFailureKind.ContextTooLong, $"{endpoint.Model} can't take a request this long. Lower the context window in Settings › AI.");
        }
        return Fail(endpoint, LlmFailureKind.BadResponse, $"{host} turned the request down ({(int)status}). Check the base URL and the model.");
    }

    // The reply is only looked at to classify it; it is never kept or logged.
    private static async Task<bool> SaysContextTooLongAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        var text = await response.Content.ReadAsStringAsync(cancellationToken);
        return text.Contains("context", StringComparison.OrdinalIgnoreCase) || text.Contains("too long", StringComparison.OrdinalIgnoreCase);
    }

    private LlmFailureException Fail(LlmEndpoint endpoint, LlmFailureKind kind, string message)
    {
        logger.LogWarning("The language model call failed: {Kind} at {Host} with model {Model}", kind, endpoint.Host, endpoint.Model);
        return new LlmFailureException(new LlmFailure(kind, message, endpoint.ProviderId));
    }
}
