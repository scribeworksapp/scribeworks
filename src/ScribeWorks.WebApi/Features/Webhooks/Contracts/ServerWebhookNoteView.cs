namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>A read-only line for a server webhook in everyone's own list (H3).</summary>
public record ServerWebhookNoteView(
    string Name,
    string Host,
    string EventsLabel,
    string ContentLabel,
    string AddedBy);
