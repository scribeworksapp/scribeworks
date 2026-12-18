namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>A provider row (L3). Never carries a key: KeyLast4 is all the browser sees. Kind is openrouter, local or custom; Where is local or cloud; Status is working, not_in_use, unreachable, key_refused or no_credit.</summary>
public record ProviderView(
    Guid Id,
    string Name,
    string Kind,
    string KindLabel,
    string Where,
    string? Address,
    int ModelCount,
    string Status,
    string StatusLabel,
    string? StatusSince,
    string CreditLabel,
    string? LimitLabel,
    string? ServerLabel,
    string? KeyLast4,
    bool Locked,
    IReadOnlyList<ProviderModelView> Models,
    string? SpeechLabel = null);
