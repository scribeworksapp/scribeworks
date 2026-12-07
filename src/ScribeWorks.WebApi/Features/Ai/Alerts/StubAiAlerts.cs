using System.Text.Json;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.Settings;

namespace ScribeWorks.WebApi.Features.Ai.Alerts;

#pragma warning disable S1135
// TODO: replace with the real alerts: one per provider that is unreachable, refuses its key or has no credit, and one per task whose
// model is gone. Today an admin in a browser gets the golden list; a member and every device session get [].
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(IAiAlerts))]
public class StubAiAlerts(IAiCaller caller) : IAiAlerts
{
    private static readonly IReadOnlyList<AiAlertView> ALERTS = JsonSerializer.Deserialize<IReadOnlyList<AiAlertView>>(ALERTS_JSON, JsonSerializerOptions.Web)!;

    public Task<IReadOnlyList<AiAlertView>> ListAsync() => Task.FromResult(caller.IsAdminInBrowser ? ALERTS : []);

    private const string ALERTS_JSON = """
[
  {
    "code": "provider_unreachable",
    "providerId": "7c2e3f1b-5d6a-4b8f-8e32-1a4b9d6c8f22",
    "title": "Office GPU is unreachable",
    "detail": "Clean-up for 3 recordings waits and retries every 5 minutes.",
    "actionLabel": "Check the server",
    "since": "Since 08:12"
  },
  {
    "code": "key_refused",
    "providerId": "6b1d2e0a-4c5f-4a7e-9d21-0f3a8c5b7e11",
    "title": "OpenRouter refused the server's key",
    "detail": "Summaries are on hold.",
    "actionLabel": "Replace key",
    "since": "Since 07:40"
  },
  {
    "code": "no_credit",
    "providerId": "6b1d2e0a-4c5f-4a7e-9d21-0f3a8c5b7e11",
    "title": "No OpenRouter credit left",
    "detail": "6 recordings waiting.",
    "actionLabel": "Top up on OpenRouter",
    "since": "Since 07:40"
  },
  {
    "code": "model_gone",
    "providerId": "6b1d2e0a-4c5f-4a7e-9d21-0f3a8c5b7e11",
    "title": "Claude Haiku 5.5 is no longer on OpenRouter",
    "detail": "Default now runs on its fallback, Gemini 3.1 Flash Lite.",
    "actionLabel": "Pick a model",
    "since": "Since 4 Dec"
  }
]
""";
}
