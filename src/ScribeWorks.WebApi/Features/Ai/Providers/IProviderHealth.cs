using ScribeWorks.WebApi.Features.Ai.Data;

namespace ScribeWorks.WebApi.Features.Ai.Providers;

// The one writer of a provider's status. The completion reports on each call, the catalogue refresh after it runs, and the key
// check when an admin tests a key.
public interface IProviderHealth
{
    // Writes Status, and StatusSince only when the status changes. Always stamps CheckedAt. A provider that is not stored (the
    // environment one, or a removed one) is ignored.
    Task ReportAsync(Guid providerId, ProviderStatus status, CancellationToken cancellationToken);
}
