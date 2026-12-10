using System.Security.Claims;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Device;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Phone;

// The phone route is for a phone's own device session only: a cookie caller has none.
public static class PhoneSession
{
    // 404 no_device_session for a caller that isn't a phone.
    public static Guid Require(ClaimsPrincipal user)
        => DeviceSessionClaim.Of(user) ?? throw new NotFoundException(VoiceErrors.NO_DEVICE_SESSION);
}
