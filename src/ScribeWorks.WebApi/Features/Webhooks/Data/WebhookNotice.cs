namespace ScribeWorks.WebApi.Features.Webhooks.Data;

// A message for a person about one of their webhooks (shown as a banner until seen).
public class WebhookNotice
{
    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    public required string WebhookId { get; set; }

    public required string Title { get; set; }

    public required string Text { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset? SeenAt { get; set; }
}
