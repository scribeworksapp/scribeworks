namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>GET /api/server-webhooks, admins only (H3).</summary>
public record ServerWebhooksPageView(
    string PeopleLabel,
    IReadOnlyList<ServerWebhookRowView> Rows,
    IReadOnlyList<TurnedOffNoteView> TurnedOff);
