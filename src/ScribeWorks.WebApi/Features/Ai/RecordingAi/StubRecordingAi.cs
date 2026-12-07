using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Ai.RecordingAi;

#pragma warning disable S1135
// TODO: replace with the real card: read the recording's calls and its Regenerate options. Today it returns the golden card for the
// owner (a browser or the owner's own device session) and 404 for everyone else.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(IRecordingAi))]
public class StubRecordingAi(AppDbContext db, ICurrentUser currentUser) : IRecordingAi
{
    private static readonly RecordingAiView RECORDING_AI = JsonSerializer.Deserialize<RecordingAiView>(RECORDING_AI_JSON, JsonSerializerOptions.Web)!;

    public async Task<RecordingAiView> GetAsync(Guid recordingId)
    {
        var userId = currentUser.Id;
        if (!await db.Recordings.AnyAsync(r => r.Id == recordingId && r.UserId == userId && r.DeletedAt == null))
        {
            throw new NotFoundException("not_found");
        }

        return RECORDING_AI;
    }

    private const string RECORDING_AI_JSON = """
{
  "tasks": [
    {
      "task": "summary",
      "label": "Summary",
      "where": "cloud",
      "modelLabel": "Claude Haiku 5.5",
      "providerName": "OpenRouter",
      "tokensLabel": "14,210 in · 812 out",
      "costLabel": "$0.018",
      "byFallback": false,
      "fallbackNote": null,
      "splitNote": null,
      "waitingFor": null
    },
    {
      "task": "cleanup",
      "label": "Clean-up",
      "where": "local",
      "modelLabel": "qwen3:14b",
      "providerName": "Office GPU",
      "tokensLabel": "13,950 in · 13,402 out",
      "costLabel": "free",
      "byFallback": false,
      "fallbackNote": null,
      "splitNote": null,
      "waitingFor": null
    }
  ],
  "totalLabel": "$0.018",
  "footnote": "Server's models. Cost as OpenRouter reported it.",
  "regenerate": {
    "options": [
      {
        "model": {
          "providerId": "6b1d2e0a-4c5f-4a7e-9d21-0f3a8c5b7e11",
          "modelId": "anthropic/claude-haiku-5.5"
        },
        "label": "Regenerate with Claude Haiku 5.5",
        "subLabel": "The Summary model · ≈ $0.016",
        "costLabel": "≈ $0.016",
        "where": "cloud"
      },
      {
        "model": {
          "providerId": "7c2e3f1b-5d6a-4b8f-8e32-1a4b9d6c8f22",
          "modelId": "qwen3:14b"
        },
        "label": "Regenerate with qwen3:14b",
        "subLabel": "Office GPU · Local · free",
        "costLabel": "free",
        "where": "local"
      }
    ],
    "canPick": true
  }
}
""";
}
