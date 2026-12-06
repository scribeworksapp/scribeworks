namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>The one reply that shows a signing secret (H3): create and rotate.</summary>
public record WebhookSecretView(
    string Id,
    string Secret);
