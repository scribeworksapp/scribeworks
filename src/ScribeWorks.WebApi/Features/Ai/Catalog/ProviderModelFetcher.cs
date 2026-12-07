using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Ai.Catalog;

// Reads a provider's model list over the named client "llm": GET {base}/models for every kind; for OpenRouter also its public
// Zero Data Retention list (D19), and for a local server Ollama's sizes and context lengths when it has them.
[RegisterSingleton]
public sealed class ProviderModelFetcher(IHttpClientFactory clients, TimeProvider clock)
{
    private static readonly TimeSpan LIMIT = TimeSpan.FromSeconds(30);

    private const decimal PER_MILLION = 1_000_000m;

    public async Task<FetchedCatalog> FetchAsync(ProviderRecord provider, IReadOnlySet<string> knownModelIds, CancellationToken cancellationToken)
    {
        var data = (await GetAsync(provider, Url(provider, "models"), cancellationToken, required: true))?["data"] as JsonArray
            ?? throw new CatalogFetchException(ProviderStatus.Unreachable, "The provider did not give a list of models.");
        if (provider.Kind == ProviderKind.OpenRouter)
        {
            var models = data.Select(OpenRouterModel).OfType<FetchedModel>().ToList();
            return new FetchedCatalog(models, await ZdrModelIdsAsync(provider, cancellationToken));
        }

        var listed = data.Select(OpenAiModel).OfType<FetchedModel>().ToList();
        if (provider.Kind == ProviderKind.Local)
        {
            listed = await WithOllamaDetailsAsync(provider, listed, knownModelIds, cancellationToken);
        }
        return new FetchedCatalog(listed, null);
    }

    private static FetchedModel? OpenAiModel(JsonNode? item)
    {
        var id = Text(item?["id"]);
        return id == null ? null : new FetchedModel(id, id, WholeNumber(item?["context_length"]), null, null, null);
    }

    private static FetchedModel? OpenRouterModel(JsonNode? item)
    {
        var id = Text(item?["id"]);
        if (id == null)
        {
            return null;
        }
        return new FetchedModel(
            id, Text(item?["name"]) ?? id, WholeNumber(item?["context_length"]),
            PerMillion(item?["pricing"]?["prompt"]), PerMillion(item?["pricing"]?["completion"]), null);
    }

    // OpenRouter prices are strings of USD per token. A negative one ("-1", the routers) means no fixed price.
    private static decimal? PerMillion(JsonNode? node)
    {
        var text = Text(node);
        return text != null && decimal.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var perToken) && perToken >= 0
            ? perToken * PER_MILLION
            : null;
    }

    private async Task<IReadOnlySet<string>?> ZdrModelIdsAsync(ProviderRecord provider, CancellationToken cancellationToken)
    {
        try
        {
            var rows = (await GetAsync(provider, Url(provider, "endpoints/zdr"), cancellationToken, required: false))?["data"] as JsonArray;
            return rows?.Select(row => Text(row?["model_id"])).OfType<string>().ToHashSet(StringComparer.Ordinal);
        }
        catch (CatalogFetchException)
        {
            return null;
        }
    }

    // Ollama keeps sizes at /api/tags and a model's context length at /api/show. Other servers have neither: that is fine.
    private async Task<List<FetchedModel>> WithOllamaDetailsAsync(
        ProviderRecord provider, List<FetchedModel> listed, IReadOnlySet<string> knownModelIds, CancellationToken cancellationToken)
    {
        var sizes = new Dictionary<string, long>(StringComparer.Ordinal);
        try
        {
            var tags = (await GetAsync(provider, OriginUrl(provider, "api/tags"), cancellationToken, required: false))?["models"] as JsonArray;
            foreach (var tag in tags ?? [])
            {
                if (Text(tag?["name"]) is { } name && tag?["size"] is JsonValue size && size.TryGetValue<long>(out var bytes))
                {
                    sizes[name] = bytes;
                }
            }
        }
        catch (CatalogFetchException)
        {
            return listed;
        }
        if (sizes.Count == 0)
        {
            return listed;
        }

        var result = new List<FetchedModel>();
        foreach (var model in listed)
        {
            var context = model.ContextTokens;
            if (context == null && !knownModelIds.Contains(model.Id))
            {
                context = await OllamaContextAsync(provider, model.Id, cancellationToken);
            }
            result.Add(model with { ContextTokens = context, SizeBytes = sizes.TryGetValue(model.Id, out var bytes) ? bytes : null });
        }
        return result;
    }

    private async Task<int?> OllamaContextAsync(ProviderRecord provider, string modelId, CancellationToken cancellationToken)
    {
        try
        {
            var body = new JsonObject { ["model"] = modelId };
            var info = (await SendAsync(provider, HttpMethod.Post, OriginUrl(provider, "api/show"), body, cancellationToken, required: false))?["model_info"] as JsonObject;
            return info?.FirstOrDefault(p => p.Key.EndsWith(".context_length", StringComparison.Ordinal)).Value is { } length ? WholeNumber(length) : null;
        }
        catch (CatalogFetchException)
        {
            return null;
        }
    }

    private Task<JsonNode?> GetAsync(ProviderRecord provider, string url, CancellationToken cancellationToken, bool required)
        => SendAsync(provider, HttpMethod.Get, url, null, cancellationToken, required);

    private async Task<JsonNode?> SendAsync(ProviderRecord provider, HttpMethod method, string url, JsonNode? body, CancellationToken cancellationToken, bool required)
    {
        using var limit = new CancellationTokenSource(LIMIT, clock);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, limit.Token);
        try
        {
            using var request = new HttpRequestMessage(method, url);
            if (!string.IsNullOrEmpty(provider.ApiKey))
            {
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", provider.ApiKey);
            }
            if (body != null)
            {
                request.Content = JsonContent.Create(body);
            }
            using var client = clients.CreateClient(LlmClientSetup.HTTP_CLIENT_NAME);
            using var response = await client.SendAsync(request, linked.Token);
            if (!response.IsSuccessStatusCode)
            {
                throw new CatalogFetchException(StatusOf(response.StatusCode, required), $"The provider answered {(int)response.StatusCode}.");
            }
            return await response.Content.ReadFromJsonAsync<JsonNode>(linked.Token);
        }
        catch (OperationCanceledException) when (limit.IsCancellationRequested && !cancellationToken.IsCancellationRequested)
        {
            throw new CatalogFetchException(ProviderStatus.Unreachable, "The provider did not answer in time.");
        }
        catch (HttpRequestException)
        {
            throw new CatalogFetchException(ProviderStatus.Unreachable, "The provider did not answer.");
        }
        catch (System.Text.Json.JsonException)
        {
            throw new CatalogFetchException(ProviderStatus.Unreachable, "The provider did not answer with JSON.");
        }
    }

    // Only the main list says what the key may do; a side call that fails is never taken as a refused key.
    private static ProviderStatus StatusOf(HttpStatusCode status, bool required) => !required
        ? ProviderStatus.Unreachable
        : status switch
        {
            HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden => ProviderStatus.KeyRefused,
            HttpStatusCode.PaymentRequired => ProviderStatus.NoCredit,
            _ => ProviderStatus.Unreachable,
        };

    private static string Url(ProviderRecord provider, string path) => $"{provider.BaseUrl.TrimEnd('/')}/{path}";

    private static string OriginUrl(ProviderRecord provider, string path) => $"{new Uri(provider.BaseUrl).GetLeftPart(UriPartial.Authority)}/{path}";

    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) && text.Length > 0 ? text : null;

    private static int? WholeNumber(JsonNode? node) => node is JsonValue value && value.TryGetValue<int>(out var number) && number > 0 ? number : null;
}
