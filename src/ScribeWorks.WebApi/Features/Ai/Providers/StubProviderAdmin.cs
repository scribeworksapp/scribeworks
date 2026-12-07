using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Ai.Providers;

#pragma warning disable S1135
// TODO: replace with the real provider admin: save and soft-delete providers, seal the key, find models on a server and check an
// OpenRouter key. Today it returns the golden reply after the real guards and the request checks below, and saves nothing.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(IProviderAdmin))]
public class StubProviderAdmin(IProviderStore store, AppDbContext db) : IProviderAdmin
{
    private static readonly ProviderView PROVIDER = JsonSerializer.Deserialize<ProviderView>(PROVIDER_JSON, JsonSerializerOptions.Web)!;
    private static readonly DiscoveryView DISCOVERY = JsonSerializer.Deserialize<DiscoveryView>(DISCOVERY_JSON, JsonSerializerOptions.Web)!;
    private static readonly KeyCheckView KEY_CHECK = JsonSerializer.Deserialize<KeyCheckView>(KEY_CHECK_JSON, JsonSerializerOptions.Web)!;

    public Task<ProviderView> AddAsync(AddProviderRequest request)
    {
        Check(request.BaseUrl, request.Models.Count);
        return Task.FromResult(PROVIDER);
    }

    public async Task<ProviderView> UpdateAsync(Guid id, UpdateProviderRequest request)
    {
        await ChangeableAsync(id);
        Check(request.BaseUrl, request.Models.Count);
        return PROVIDER;
    }

    public async Task DeleteAsync(Guid id)
    {
        await ChangeableAsync(id);
        if (await db.LlmTaskSettings.AnyAsync(s => s.ProviderId == id || s.FallbackProviderId == id))
        {
            throw new ConflictException("provider_in_use");
        }
    }

    public Task<DiscoveryView> DiscoverAsync(DiscoverRequest request) => Task.FromResult(DISCOVERY);

    public Task<KeyCheckView> CheckKeyAsync(KeyCheckRequest request) => Task.FromResult(KEY_CHECK);

    // 404 for an unknown or removed provider, 409 for the one the environment sets.
    private async Task ChangeableAsync(Guid id)
    {
        _ = await store.GetAsync(id, CancellationToken.None) ?? throw new NotFoundException("not_found");
        if (id == LlmProviders.ENVIRONMENT_ID)
        {
            throw new ConflictException("locked_by_environment");
        }
    }

    private static void Check(string baseUrl, int modelCount)
    {
        if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var url) || url.Scheme is not ("http" or "https"))
        {
            throw new BadRequestException("invalid_url", "baseUrl");
        }

        if (modelCount == 0)
        {
            throw new BadRequestException("no_models_ticked", "models");
        }
    }

    private const string PROVIDER_JSON = """
{
  "id": "6b1d2e0a-4c5f-4a7e-9d21-0f3a8c5b7e11",
  "name": "OpenRouter",
  "kind": "openrouter",
  "kindLabel": "OpenRouter",
  "where": "cloud",
  "address": "openrouter.ai",
  "modelCount": 318,
  "status": "working",
  "statusLabel": "Working",
  "statusSince": "Since 4 Dec, 09:12",
  "creditLabel": "$18.42 left",
  "limitLabel": "$25 monthly limit",
  "serverLabel": null,
  "keyLast4": "3f9a",
  "locked": false,
  "models": [
    {
      "modelId": "anthropic/claude-haiku-5.5",
      "label": "Claude Haiku 5.5",
      "contextTokens": 200000,
      "contextLabel": "200k",
      "enabled": true,
      "splits": false
    },
    {
      "modelId": "google/gemini-3.1-flash-lite",
      "label": "Gemini 3.1 Flash Lite",
      "contextTokens": 1000000,
      "contextLabel": "1M",
      "enabled": true,
      "splits": false
    }
  ]
}
""";

    private const string DISCOVERY_JSON = """
{
  "serverLabel": "Ollama 0.9",
  "summary": "Found Ollama 0.9 with 5 models",
  "hint": "Context lengths come from the server. Tick the ones ScribeWorks may use.",
  "models": [
    {
      "modelId": "gemma3:12b",
      "sizeLabel": "8.1 GB",
      "contextTokens": 131072,
      "contextLabel": "131k",
      "canChat": true,
      "splits": false,
      "note": null
    },
    {
      "modelId": "qwen3:14b",
      "sizeLabel": "9.3 GB",
      "contextTokens": 40960,
      "contextLabel": "41k",
      "canChat": true,
      "splits": false,
      "note": "Fits a 2-hour recording in one pass"
    },
    {
      "modelId": "llama3.1:8b",
      "sizeLabel": "4.9 GB",
      "contextTokens": 131072,
      "contextLabel": "131k",
      "canChat": true,
      "splits": false,
      "note": null
    },
    {
      "modelId": "qwen3:8b",
      "sizeLabel": "5.2 GB",
      "contextTokens": 8192,
      "contextLabel": "8k",
      "canChat": true,
      "splits": true,
      "note": "Small context: recordings over ~35 min are split into parts"
    },
    {
      "modelId": "nomic-embed-text",
      "sizeLabel": "0.3 GB",
      "contextTokens": 8192,
      "contextLabel": "8k",
      "canChat": false,
      "splits": false,
      "note": "Not a chat model, can't be used"
    }
  ]
}
""";

    private const string KEY_CHECK_JSON = """
{
  "works": true,
  "message": "The key works",
  "creditLabel": "$18.42 left",
  "limitLabel": "$25 monthly limit"
}
""";
}
