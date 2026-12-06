namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>GET /api/webhooks/summary (H3), for the phone's Settings row.</summary>
public record WebhooksSummaryView(
    int MineOn,
    int MineFailing,
    int ServerCount,
    string SettingsUrl);
