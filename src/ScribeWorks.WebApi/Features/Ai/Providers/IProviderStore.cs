namespace ScribeWorks.WebApi.Features.Ai.Providers;

// Reads the providers an admin added, with the synthesised "From environment" one when SCRIBEWORKS_LLM_BASE_URL is set (D14).
// Soft-deleted providers are never returned.
public interface IProviderStore
{
    Task<IReadOnlyList<ProviderRecord>> ListAsync(CancellationToken cancellationToken);

    // Null for an unknown or removed provider.
    Task<ProviderRecord?> GetAsync(Guid id, CancellationToken cancellationToken);
}
