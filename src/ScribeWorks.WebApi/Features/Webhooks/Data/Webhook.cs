namespace ScribeWorks.WebApi.Features.Webhooks.Data;

// One place events are sent to. Soft delete only: DeletedAt. The signing secret is only ever kept protected (Data
// Protection, purpose SECRET_PURPOSE); SecretHint is its last four characters, for the screens.
public class Webhook
{
    public const string SECRET_PURPOSE = "webhook-secret";

    public const int NAME_MAX = 80;

    public const int URL_MAX = 2000;

    public required string Id { get; set; }

    public WebhookScope Scope { get; set; }

    public Guid OwnerId { get; set; }

    public required string Name { get; set; }

    public required string Url { get; set; }

    // Event types, comma-joined.
    public required string Events { get; set; }

    public bool IncludeText { get; set; }

    public bool Active { get; set; }

    public DateTimeOffset? TurnedOffAt { get; set; }

    public string? TurnedOffReason { get; set; }

    public int ConsecutiveFailures { get; set; }

    public DateTimeOffset? FailingSince { get; set; }

    public required string SecretProtected { get; set; }

    public required string SecretHint { get; set; }

    public string? OldSecretProtected { get; set; }

    public DateTimeOffset? OldSecretUntil { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset? DeletedAt { get; set; }
}
