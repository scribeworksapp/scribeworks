namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>The banner for a webhook that was turned off (H3).</summary>
public record TurnedOffNoteView(
    string WebhookId,
    string Title,
    string Text);
