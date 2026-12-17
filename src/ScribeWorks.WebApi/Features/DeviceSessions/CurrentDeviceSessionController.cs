using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Device;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.DeviceSessions;

// DELETE /api/auth/device-sessions/current (C4): the app signs itself out by ending the device session its bearer names. A
// cookie caller has no device session and gets 404 no_device_session. SignedIn, so a pending person's phone can sign out too.
[Route("api/auth/device-sessions/current")]
public class CurrentDeviceSessionController(DeviceSignIn signIn) : ApiControllerBase
{
    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpDelete]
    [Authorize(Policy = SignedInPolicy.NAME)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<NoContentResult> Delete() => NoContentAfter(signIn.EndCurrentAsync(DeviceSessionClaim.Of(User)));
}
