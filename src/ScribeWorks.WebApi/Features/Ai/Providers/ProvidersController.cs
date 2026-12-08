using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Ai.Providers;

[Route("api/settings/ai")]
[Authorize(Policy = AdminPolicy.NAME)]
public class ProvidersController(IProviderAdmin providers) : ApiControllerBase
{
    [HttpPost("providers")]
    [ProducesResponseType<ProviderView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<ProviderView> Post(AddProviderRequest request) => providers.AddAsync(request);

    [HttpPut("providers/{id:guid}")]
    [ProducesResponseType<ProviderView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<ProviderView> Put(Guid id, UpdateProviderRequest request) => providers.UpdateAsync(id, request);

    [HttpDelete("providers/{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<NoContentResult> Delete(Guid id) => NoContentAfter(providers.DeleteAsync(id));

    [HttpPost("discover")]
    [ProducesResponseType<DiscoveryView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<DiscoveryView> Discover(DiscoverRequest request) => providers.DiscoverAsync(request);

    [HttpPost("openrouter/check")]
    [ProducesResponseType<KeyCheckView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<KeyCheckView> CheckKey(KeyCheckRequest request) => providers.CheckKeyAsync(request);
}
