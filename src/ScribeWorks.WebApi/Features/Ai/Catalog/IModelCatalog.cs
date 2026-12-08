using ScribeWorks.WebApi.Features.Ai.Contracts;

namespace ScribeWorks.WebApi.Features.Ai.Catalog;

// The models an admin may pick from (L4).
public interface IModelCatalog
{
    Task<PickerView> ListAsync(PickerQuery query);

    // Asks the provider for its model list again.
    Task RefreshAsync(Guid providerId, CancellationToken cancellationToken);
}
