using System.Text;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Features.Ai.Providers;

// A provider as the server uses it, with the key unsealed. Never sent to a browser. LockedByEnvironment is true for the
// synthesised "From environment" provider, which can't be edited or removed (D14). ToString names the provider and host only,
// so a stray log line can't print the key.
public sealed record ProviderRecord(
    Guid Id,
    string Name,
    ProviderKind Kind,
    ModelWhere Where,
    string BaseUrl,
    string? ApiKey,
    string? KeyLast4,
    ProviderStatus Status,
    DateTimeOffset StatusSince,
    string? CreditLabel,
    string? LimitLabel,
    string? ServerLabel,
    DateTimeOffset? CheckedAt,
    bool LockedByEnvironment)
{
    private bool PrintMembers(StringBuilder builder)
    {
        builder.Append("Id = ").Append(Id).Append(", Name = ").Append(Name).Append(", Kind = ").Append(Kind);
        return true;
    }
}
