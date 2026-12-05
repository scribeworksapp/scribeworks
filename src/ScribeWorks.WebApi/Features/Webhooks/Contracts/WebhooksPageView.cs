namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>GET /api/webhooks (H3).</summary>
public record WebhooksPageView(
    string ServerName,
    IReadOnlyList<WebhookRowView> Rows,
    IReadOnlyList<ServerWebhookNoteView> ServerWebhooks);
