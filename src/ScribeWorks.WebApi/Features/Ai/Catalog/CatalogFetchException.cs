using ScribeWorks.WebApi.Features.Ai.Data;

namespace ScribeWorks.WebApi.Features.Ai.Catalog;

// A provider's list could not be read. Status is what to report for the provider. The message never holds the key.
public sealed class CatalogFetchException(ProviderStatus status, string message) : Exception(message)
{
    public ProviderStatus Status { get; } = status;
}
