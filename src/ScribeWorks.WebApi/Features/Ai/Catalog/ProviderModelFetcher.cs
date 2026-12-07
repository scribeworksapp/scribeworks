using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Ai.Catalog;

// Reads a provider's model list over the named client "llm": GET {base}/models for every kind; for OpenRouter also its public
// Zero Data Retention list (D19). A local server goes through Find models' discovery, which also reads Ollama's context lengths.
[RegisterSingleton]
public sealed class ProviderModelFetcher(IHttpClientFactory clients, IProviderDiscovery discovery, TimeProvider clock)
{
    private static readonly TimeSpan LIMIT = TimeSpan.FromSeconds(30);

    private const decimal PER_MILLION = 1_000_000m;

    public async Task<FetchedCatalog> FetchAsync(ProviderRecord provider, CancellationToken cancellationToken)
    {
        if (provider.Kind == ProviderKind.Local)
        {
            return await DiscoverAsync(provider, cancellationToken);
        }

        var data = (await GetAsync(provider, Url(provider, "models"), cancellationToken, required: true))?["data"] as JsonArray
            ?? throw new CatalogFetchException(ProviderStatus.Unreachable, "The provider did not give a list of models.");
        if (provider.Kind == ProviderKind.OpenRouter)
        {
            var models = data.Select(OpenRouterModel).OfType<FetchedModel>().ToList();
            return new FetchedCatalog(models, await ZdrModelIdsAsync(provider, cancellationToken), null);
        }

        return new FetchedCatalog([.. data.Select(OpenAiModel).OfType<FetchedModel>()], null, null);
    }

    private async Task<FetchedCatalog> DiscoverAsync(ProviderRecord provider, CancellationToken cancellationToken)
    {
        try
        {
            var found = await discovery.DiscoverForRefreshAsync(new DiscoverRequest("local", provider.BaseUrl), cancellationToken);
            var models = found.Models.Select(m => new FetchedModel(m.ModelId, m.ModelId, m.ContextTokens > 0 ? m.ContextTokens : null, null, null, m.CanChat));
            return new FetchedCatalog([.. models], null, found.ServerLabel);
        }
        catch (BadRequestException)
        {
            throw new CatalogFetchException(ProviderStatus.Unreachable, "The provider did not give a list of models.");
        }
    }

    private static FetchedModel? OpenAiModel(JsonNode? item)
    {
        var id = Text(item?["id"]);
        return id == null ? null : new FetchedModel(id, id, WholeNumber(item?["context_length"]), null, null);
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
            PerMillion(item?["pricing"]?["prompt"]), PerMillion(item?["pricing"]?["completion"]));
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

    private Task<JsonNode?> GetAsync(ProviderRecord provider, string url, CancellationToken cancellationToken, bool required)
        => SendAsync(provider, url, cancellationToken, required);

    private async Task<JsonNode?> SendAsync(ProviderRecord provider, string url, CancellationToken cancellationToken, bool required)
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

    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) && text.Length > 0 ? text : null;

    private static int? WholeNumber(JsonNode? node) => node is JsonValue value && value.TryGetValue<int>(out var number) && number > 0 ? number : null;
}
