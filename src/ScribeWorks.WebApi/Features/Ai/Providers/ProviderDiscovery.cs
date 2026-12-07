using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.Labels;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Ai.Providers;

// Find models (W7): the OpenAI-style model list of the server, then, when it is an Ollama server, each model's size and
// context from /api/tags and /api/show. A server that isn't Ollama gives names only, and their context shows as unknown.
// Every call goes over the named client "llm" and the key is never involved: Find models runs before a provider exists.
public interface IProviderDiscovery
{
    Task<DiscoveryView> DiscoverAsync(DiscoverRequest request, CancellationToken cancellationToken);

    // The same read for a refresh of a known server: a server that lists no models is a server with no models, not a failure.
    Task<DiscoveryView> DiscoverForRefreshAsync(DiscoverRequest request, CancellationToken cancellationToken);
}

[RegisterSingleton(For = typeof(IProviderDiscovery))]
public sealed class ProviderDiscovery(ILlmClient client, IHttpClientFactory clients) : IProviderDiscovery
{
    private const int TIMEOUT_SECONDS = 15;

    private const double BYTES_PER_GB = 1_000_000_000d;

    private const string SPLIT_NOTE = "Small context: recordings over ~35 min are split into parts";

    private const string CANT_CHAT_NOTE = "Not a chat model, can't be used";

    private const string HINT = "Context lengths come from the server. Tick the ones ScribeWorks may use.";

    public Task<DiscoveryView> DiscoverAsync(DiscoverRequest request, CancellationToken cancellationToken)
        => ReadAsync(request, allowEmpty: false, cancellationToken);

    public Task<DiscoveryView> DiscoverForRefreshAsync(DiscoverRequest request, CancellationToken cancellationToken)
        => ReadAsync(request, allowEmpty: true, cancellationToken);

    private async Task<DiscoveryView> ReadAsync(DiscoverRequest request, bool allowEmpty, CancellationToken cancellationToken)
    {
        var baseUrl = ProviderUrls.Clean(request.BaseUrl) ?? throw new BadRequestException("invalid_url", "baseUrl");
        var ids = await ListAsync(baseUrl, allowEmpty, cancellationToken);

        var ollama = await ReadOllamaAsync(ProviderUrls.Root(baseUrl), cancellationToken);
        var models = new List<DiscoveredModelView>();
        foreach (var id in ids.Order(StringComparer.Ordinal))
        {
            models.Add(await ModelAsync(ProviderUrls.Root(baseUrl), id, ollama, cancellationToken));
        }
        var server = ollama?.ServerLabel ?? new Uri(baseUrl).Host;
        var count = models.Count == 1 ? "1 model" : $"{models.Count} models";
        return new DiscoveryView(server, $"Found {server} with {count}", HINT, models);
    }

    private async Task<IReadOnlyList<string>> ListAsync(string baseUrl, bool allowEmpty, CancellationToken cancellationToken)
    {
        IReadOnlyList<string> ids;
        try
        {
            ids = await client.ListModelsAsync(new LlmEndpoint(ProviderUrls.OpenAiBase(baseUrl), null, string.Empty, 0, TIMEOUT_SECONDS), cancellationToken);
        }
        catch (LlmFailureException failure) when (failure.Failure.Kind is LlmFailureKind.Unreachable or LlmFailureKind.TimedOut)
        {
            throw new BadRequestException("unreachable", "baseUrl");
        }
        catch (LlmFailureException)
        {
            throw new BadRequestException("no_model_list", "baseUrl");
        }
        return ids.Count == 0 && !allowEmpty ? throw new BadRequestException("no_model_list", "baseUrl") : ids;
    }

    // Null when the server isn't Ollama: /api/tags is the one call only Ollama answers.
    private async Task<OllamaServer?> ReadOllamaAsync(string root, CancellationToken cancellationToken)
    {
        if (await GetAsync($"{root}/api/tags", cancellationToken) is not { } tags || tags["models"] is not JsonArray list)
        {
            return null;
        }
        var sizes = new Dictionary<string, long>(StringComparer.Ordinal);
        foreach (var item in list)
        {
            if (item?["name"]?.GetValue<string>() is { } name && item["size"] is JsonValue size && size.TryGetValue<long>(out var bytes))
            {
                sizes[name] = bytes;
            }
        }
        var version = (await GetAsync($"{root}/api/version", cancellationToken))?["version"]?.GetValue<string>();
        return new OllamaServer(VersionLabel(version), sizes);
    }

    // "0.9.2" is shown as "Ollama 0.9".
    private static string VersionLabel(string? version)
    {
        var parts = (version ?? "").Split('.').Take(2).ToArray();
        return parts.Length == 2 ? $"Ollama {parts[0]}.{parts[1]}" : "Ollama";
    }

    private async Task<DiscoveredModelView> ModelAsync(string root, string id, OllamaServer? ollama, CancellationToken cancellationToken)
    {
        if (ollama == null)
        {
            return new DiscoveredModelView(id, "Unknown", 0, "Unknown", !LooksLikeEmbedding(id), false, LooksLikeEmbedding(id) ? CANT_CHAT_NOTE : null);
        }
        var shown = await PostAsync($"{root}/api/show", new JsonObject { ["model"] = id }, cancellationToken);
        var context = ContextOf(shown);
        var canChat = CanChat(id, shown);
        var splits = canChat && context is > 0 and < ProviderViews.SMALL_CONTEXT_TOKENS;
        return new DiscoveredModelView(
            id,
            ollama.Sizes.TryGetValue(id, out var bytes) ? (bytes / BYTES_PER_GB).ToString("0.0", CultureInfo.InvariantCulture) + " GB" : "Unknown",
            context,
            context > 0 ? TokenLabels.Context(context) : "Unknown",
            canChat,
            splits,
            NoteOf(canChat, splits));
    }

    private static string? NoteOf(bool canChat, bool splits)
    {
        if (!canChat)
        {
            return CANT_CHAT_NOTE;
        }
        return splits ? SPLIT_NOTE : null;
    }

    // Newer Ollama lists capabilities; older ones only have the name to go by.
    private static bool CanChat(string id, JsonNode? shown)
        => shown?["capabilities"] is JsonArray capabilities
            ? capabilities.Any(c => c?.GetValue<string>() == "completion")
            : !LooksLikeEmbedding(id);

    private static bool LooksLikeEmbedding(string id) => id.Contains("embed", StringComparison.OrdinalIgnoreCase);

    // model_info holds "<architecture>.context_length".
    private static int ContextOf(JsonNode? shown)
    {
        if (shown?["model_info"] is not JsonObject info)
        {
            return 0;
        }
        foreach (var (key, value) in info)
        {
            if (key.EndsWith(".context_length", StringComparison.Ordinal) && value is JsonValue number && number.TryGetValue<int>(out var tokens))
            {
                return tokens;
            }
        }
        return 0;
    }

    private async Task<JsonNode?> GetAsync(string url, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, url);
        return await SendAsync(request, cancellationToken);
    }

    private async Task<JsonNode?> PostAsync(string url, JsonNode body, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, url) { Content = JsonContent.Create(body) };
        return await SendAsync(request, cancellationToken);
    }

    // Ollama's extras are best effort: anything but a JSON answer means "not there", never a failure of Find models.
    private async Task<JsonNode?> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        limit.CancelAfter(TimeSpan.FromSeconds(TIMEOUT_SECONDS));
        try
        {
            using var http = clients.CreateClient(LlmClientSetup.HTTP_CLIENT_NAME);
            using var response = await http.SendAsync(request, limit.Token);
            return response.IsSuccessStatusCode ? await response.Content.ReadFromJsonAsync<JsonNode>(limit.Token) : null;
        }
        catch (Exception exception) when (exception is HttpRequestException or System.Text.Json.JsonException
            || (exception is OperationCanceledException && !cancellationToken.IsCancellationRequested))
        {
            return null;
        }
    }

    private sealed record OllamaServer(string ServerLabel, IReadOnlyDictionary<string, long> Sizes);
}
