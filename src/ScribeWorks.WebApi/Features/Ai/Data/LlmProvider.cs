using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Features.Ai.Data;

// An AI provider an admin added (D1). The key is sealed with data protection and never leaves the server: only KeyLast4 does.
// Removed providers are soft-deleted (DeletedAt). The labels are made by the server and shown as they are.
public class LlmProvider
{
    public Guid Id { get; set; }

    public required string Name { get; set; }

    public ProviderKind Kind { get; set; }

    public ModelWhere Where { get; set; }

    public required string BaseUrl { get; set; }

    public string? ProtectedApiKey { get; set; }

    public string? KeyLast4 { get; set; }

    public ProviderStatus Status { get; set; }

    // When Status last changed.
    public DateTimeOffset StatusSince { get; set; }

    public string? CreditLabel { get; set; }

    public string? LimitLabel { get; set; }

    public string? ServerLabel { get; set; }

    public DateTimeOffset? CheckedAt { get; set; }

    public DateTimeOffset? DeletedAt { get; set; }
}
