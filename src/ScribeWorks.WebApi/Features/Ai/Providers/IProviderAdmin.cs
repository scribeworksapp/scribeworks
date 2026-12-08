using ScribeWorks.WebApi.Features.Ai.Contracts;

namespace ScribeWorks.WebApi.Features.Ai.Providers;

// An admin's changes to providers (L3): add, edit, remove, Find models and Check key.
public interface IProviderAdmin
{
    Task<ProviderView> AddAsync(AddProviderRequest request);

    Task<ProviderView> UpdateAsync(Guid id, UpdateProviderRequest request);

    // Soft delete.
    Task DeleteAsync(Guid id);

    Task<DiscoveryView> DiscoverAsync(DiscoverRequest request);

    Task<KeyCheckView> CheckKeyAsync(KeyCheckRequest request);
}
