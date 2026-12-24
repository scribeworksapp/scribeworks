using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.DeviceSessions.Views;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Device;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.DeviceSessions;

// A phone's sign-in and the person's signed-in devices (C4). Minting is for a signed-in person, pending included (the confirm
// page); the exchange is anonymous, rate-limited and never cached; listing and ending follow SignedIn, by cookie or bearer.
[Route("api/auth/device-sessions")]
[Authorize(Policy = SignedInPolicy.NAME)]
public class DeviceSessionsController(DeviceSignIn signIn) : ApiControllerBase
{
    [HttpPost("codes")]
    [ProducesResponseType<DeviceSignInCodeView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public Task<DeviceSignInCodeView> Mint(DeviceSignInCodeRequest request) => signIn.MintAsync(request, $"{Request.Scheme}://{Request.Host}");

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPost("exchange")]
    [AllowAnonymous]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [ProducesResponseType<DeviceSessionExchangeView>(StatusCodes.Status201Created)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status429TooManyRequests)]
    public async Task<ObjectResult> Exchange(DeviceSessionExchangeRequest request)
        => StatusCode(StatusCodes.Status201Created, await signIn.ExchangeAsync(request, HttpContext.Connection.RemoteIpAddress));

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpGet]
    [ProducesResponseType<DeviceSessionsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public Task<DeviceSessionsView> List() => signIn.ListAsync(DeviceSessionClaim.Of(User));

    [HttpDelete("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<NoContentResult> End(Guid id) => NoContentAfter(signIn.EndAsync(id, DeviceSessionClaim.Of(User)));
}
