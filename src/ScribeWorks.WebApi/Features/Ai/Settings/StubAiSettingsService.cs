using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Ai.Settings;

#pragma warning disable S1135
// TODO: replace with the real settings service: read the page from the provider store, task settings and privacy row, and save a
// task's model and the privacy switch. Today it returns the golden page after the real guards and the checks below.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(IAiSettingsService))]
public class StubAiSettingsService(IAiCaller caller, AppDbContext db) : IAiSettingsService
{
    private static readonly AiSettingsView ADMIN = JsonSerializer.Deserialize<AiSettingsView>(ADMIN_JSON, JsonSerializerOptions.Web)!;
    private static readonly AiSettingsView MEMBER = JsonSerializer.Deserialize<AiSettingsView>(MEMBER_JSON, JsonSerializerOptions.Web)!;

    public Task<AiSettingsView> GetAsync() => Task.FromResult(caller.IsAdminInBrowser ? ADMIN : MEMBER);

    public async Task<AiSettingsView> SetTaskAsync(string task, TaskModelRequest request)
    {
        var parsed = ParseTask(task);
        if (parsed == LlmTask.Default && request.Model == null)
        {
            throw new BadRequestException("default_required", "model");
        }

        var primary = await FindAsync(request.Model, "model");
        var fallback = await FindAsync(request.Fallback, "fallback");
        if (primary == ModelWhere.Local && fallback == ModelWhere.Cloud)
        {
            throw new BadRequestException("fallback_leaves_network", "fallback");
        }

        return ADMIN;
    }

    public Task<AiSettingsView> SetPrivacyAsync(PrivacyRequest request) => Task.FromResult(ADMIN);

    private static LlmTask ParseTask(string task) => task.ToLowerInvariant() switch
    {
        "default" => LlmTask.Default,
        "summary" => LlmTask.Summary,
        "cleanup" => LlmTask.Cleanup,
        _ => throw new NotFoundException("not_found"),
    };

    // Where the model runs, or null when no model was given. unknown_model for a model no live provider offers.
    private async Task<ModelWhere?> FindAsync(ModelRefView? model, string field)
    {
        if (model == null)
        {
            return null;
        }

        var where = await db.LlmModels
            .Where(m => m.ProviderId == model.ProviderId && m.ModelId == model.ModelId && m.GoneAt == null)
            .Join(db.LlmProviders.Where(p => p.DeletedAt == null), m => m.ProviderId, p => p.Id, (m, p) => (ModelWhere?)p.Where)
            .SingleOrDefaultAsync();
        return where ?? throw new BadRequestException("unknown_model", field);
    }

    private const string ADMIN_JSON = """
{
  "isAdmin": true,
  "notSetUp": false,
  "notSetUpNote": null,
  "lockedByEnvironment": false,
  "privacyNote": "Transcript text for 2 of 3 tasks leaves your network, to OpenRouter and the model's host. OpenRouter is set to use only hosts that don't keep the text. Audio never goes to an LLM.",
  "denyDataCollection": true,
  "denyDataCollectionNote": "Sends provider.data_collection = deny on every OpenRouter call. Some cheap and free models disappear from the picker.",
  "providers": [
    {
      "id": "8d3f4a2c-6e7b-4c9a-9f43-2b5c0e7d9a33",
      "name": "Studio Mac",
      "kind": "local",
      "kindLabel": "Local server · LM Studio",
      "where": "local",
      "address": "http://studio.lan:1234",
      "modelCount": 2,
      "status": "not_in_use",
      "statusLabel": "Not in use",
      "statusSince": null,
      "creditLabel": "Free",
      "limitLabel": null,
      "serverLabel": null,
      "keyLast4": null,
      "locked": false,
      "models": [
        {
          "modelId": "llama3.1:8b",
          "label": "llama3.1:8b",
          "contextTokens": 131072,
          "contextLabel": "131k",
          "enabled": true,
          "splits": false
        }
      ]
    },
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
    },
    {
      "id": "7c2e3f1b-5d6a-4b8f-8e32-1a4b9d6c8f22",
      "name": "Office GPU",
      "kind": "local",
      "kindLabel": "Local server · Ollama",
      "where": "local",
      "address": "http://10.0.4.12:11434",
      "modelCount": 4,
      "status": "working",
      "statusLabel": "Working",
      "statusSince": "Since 4 Dec, 09:12",
      "creditLabel": "Free",
      "limitLabel": null,
      "serverLabel": "Ollama 0.9",
      "keyLast4": null,
      "locked": false,
      "models": [
        {
          "modelId": "qwen3:14b",
          "label": "qwen3:14b",
          "contextTokens": 40960,
          "contextLabel": "41k",
          "enabled": true,
          "splits": false
        },
        {
          "modelId": "gemma3:12b",
          "label": "gemma3:12b",
          "contextTokens": 131072,
          "contextLabel": "131k",
          "enabled": true,
          "splits": false
        },
        {
          "modelId": "qwen3:8b",
          "label": "qwen3:8b",
          "contextTokens": 8192,
          "contextLabel": "8k",
          "enabled": true,
          "splits": true
        }
      ]
    },
    {
      "id": "9e4a5b3d-7f8c-4dab-a054-3c6d1f8e0b44",
      "name": "From setup",
      "kind": "custom",
      "kindLabel": "Custom endpoint",
      "where": "cloud",
      "address": "https://api.openai.com/v1",
      "modelCount": 1,
      "status": "not_in_use",
      "statusLabel": "Not in use",
      "statusSince": null,
      "creditLabel": "Not reported",
      "limitLabel": null,
      "serverLabel": null,
      "keyLast4": "c21e",
      "locked": false,
      "models": [
        {
          "modelId": "gpt-5-mini",
          "label": "gpt-5-mini",
          "contextTokens": 128000,
          "contextLabel": "128k",
          "enabled": true,
          "splits": false
        }
      ]
    }
  ],
  "tasks": [
    {
      "task": "default",
      "taskLabel": "Default",
      "usesDefault": false,
      "model": {
        "providerId": "6b1d2e0a-4c5f-4a7e-9d21-0f3a8c5b7e11",
        "modelId": "anthropic/claude-haiku-5.5"
      },
      "modelLabel": "Claude Haiku 5.5",
      "providerName": "OpenRouter",
      "where": "cloud",
      "fallback": {
        "providerId": "6b1d2e0a-4c5f-4a7e-9d21-0f3a8c5b7e11",
        "modelId": "google/gemini-3.1-flash-lite"
      },
      "fallbackLabel": "Gemini 3.1 Flash Lite",
      "fallbackProviderName": "OpenRouter",
      "fallbackWhere": "cloud",
      "perHourLabel": "$0.016",
      "note": null,
      "locked": false
    },
    {
      "task": "summary",
      "taskLabel": "Summary",
      "usesDefault": true,
      "model": {
        "providerId": "6b1d2e0a-4c5f-4a7e-9d21-0f3a8c5b7e11",
        "modelId": "anthropic/claude-haiku-5.5"
      },
      "modelLabel": "Claude Haiku 5.5",
      "providerName": "OpenRouter",
      "where": "cloud",
      "fallback": {
        "providerId": "6b1d2e0a-4c5f-4a7e-9d21-0f3a8c5b7e11",
        "modelId": "google/gemini-3.1-flash-lite"
      },
      "fallbackLabel": "Gemini 3.1 Flash Lite",
      "fallbackProviderName": "OpenRouter",
      "fallbackWhere": "cloud",
      "perHourLabel": "$0.016",
      "note": "Uses the default.",
      "locked": false
    },
    {
      "task": "cleanup",
      "taskLabel": "Clean-up",
      "usesDefault": false,
      "model": {
        "providerId": "7c2e3f1b-5d6a-4b8f-8e32-1a4b9d6c8f22",
        "modelId": "qwen3:14b"
      },
      "modelLabel": "qwen3:14b",
      "providerName": "Office GPU",
      "where": "local",
      "fallback": {
        "providerId": "7c2e3f1b-5d6a-4b8f-8e32-1a4b9d6c8f22",
        "modelId": "gemma3:12b"
      },
      "fallbackLabel": "gemma3:12b",
      "fallbackProviderName": "Office GPU",
      "fallbackWhere": "local",
      "perHourLabel": "free",
      "note": null,
      "locked": false
    }
  ]
}
""";

    private const string MEMBER_JSON = """
{
  "isAdmin": false,
  "notSetUp": false,
  "notSetUpNote": null,
  "lockedByEnvironment": false,
  "privacyNote": "Transcript text for 2 of 3 tasks leaves your network, to OpenRouter and the model's host. OpenRouter is set to use only hosts that don't keep the text. Audio never goes to an LLM.",
  "denyDataCollection": true,
  "denyDataCollectionNote": "Sends provider.data_collection = deny on every OpenRouter call. Some cheap and free models disappear from the picker.",
  "providers": [],
  "tasks": [
    {
      "task": "default",
      "taskLabel": "Default",
      "usesDefault": false,
      "model": {
        "providerId": "6b1d2e0a-4c5f-4a7e-9d21-0f3a8c5b7e11",
        "modelId": "anthropic/claude-haiku-5.5"
      },
      "modelLabel": "Claude Haiku 5.5",
      "providerName": "OpenRouter",
      "where": "cloud",
      "fallback": {
        "providerId": "6b1d2e0a-4c5f-4a7e-9d21-0f3a8c5b7e11",
        "modelId": "google/gemini-3.1-flash-lite"
      },
      "fallbackLabel": "Gemini 3.1 Flash Lite",
      "fallbackProviderName": "OpenRouter",
      "fallbackWhere": "cloud",
      "perHourLabel": "$0.016",
      "note": null,
      "locked": false
    },
    {
      "task": "summary",
      "taskLabel": "Summary",
      "usesDefault": true,
      "model": {
        "providerId": "6b1d2e0a-4c5f-4a7e-9d21-0f3a8c5b7e11",
        "modelId": "anthropic/claude-haiku-5.5"
      },
      "modelLabel": "Claude Haiku 5.5",
      "providerName": "OpenRouter",
      "where": "cloud",
      "fallback": {
        "providerId": "6b1d2e0a-4c5f-4a7e-9d21-0f3a8c5b7e11",
        "modelId": "google/gemini-3.1-flash-lite"
      },
      "fallbackLabel": "Gemini 3.1 Flash Lite",
      "fallbackProviderName": "OpenRouter",
      "fallbackWhere": "cloud",
      "perHourLabel": "$0.016",
      "note": null,
      "locked": false
    },
    {
      "task": "cleanup",
      "taskLabel": "Clean-up",
      "usesDefault": false,
      "model": {
        "providerId": "7c2e3f1b-5d6a-4b8f-8e32-1a4b9d6c8f22",
        "modelId": "qwen3:14b"
      },
      "modelLabel": "qwen3:14b",
      "providerName": "Office GPU",
      "where": "local",
      "fallback": {
        "providerId": "7c2e3f1b-5d6a-4b8f-8e32-1a4b9d6c8f22",
        "modelId": "gemma3:12b"
      },
      "fallbackLabel": "gemma3:12b",
      "fallbackProviderName": "Office GPU",
      "fallbackWhere": "local",
      "perHourLabel": "free",
      "note": null,
      "locked": false
    }
  ]
}
""";
}
