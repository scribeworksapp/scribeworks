namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>GET /api/webhooks/new and GET /api/webhooks/{id} (H3). Id, Status, SecretHint and OldSecretStopsLabel are null on a blank form. Scope is "user" or "server".</summary>
public record WebhookEditView(
    string? Id,
    string Name,
    string Url,
    string Scope,
    bool CanChooseScope,
    IReadOnlyList<EventOptionView> Events,
    bool IncludeText,
    bool Active,
    StatusView? Status,
    string? SecretHint,
    string? OldSecretStopsLabel,
    int DeliveriesCount,
    IReadOnlyList<PayloadSampleView> Samples);
