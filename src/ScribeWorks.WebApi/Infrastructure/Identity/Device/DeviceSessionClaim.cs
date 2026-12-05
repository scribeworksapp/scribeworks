using System.Security.Claims;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Device;

// The claim a device bearer adds to the principal: the id of the device session the phone's secret names. A cookie or test
// principal has none.
public static class DeviceSessionClaim
{
    public const string TYPE = "scribeworks:device_session";

    public static Guid? Of(ClaimsPrincipal principal)
        => Guid.TryParse(principal.FindFirst(TYPE)?.Value, out var id) ? id : null;
}
