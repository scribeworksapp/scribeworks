using System.Security.Claims;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Identity.Device;

namespace ScribeWorks.WebApi.Features.Ai.Settings;

// Who is asking, for the AI views that differ by role. A phone's device session is never an admin here (D7: the phone only reads).
public interface IAiCaller
{
    // An admin in a browser. False for a member, and for every device session, whoever's it is.
    bool IsAdminInBrowser { get; }

    // An admin by role, in a browser or on a phone.
    bool IsAdmin { get; }
}

// AG0009 asks for fields rather than the whole accessor, but the accessor is how a service reaches the request's principal.
#pragma warning disable AG0009
[RegisterPerRequest(For = typeof(IAiCaller))]
public class AiCaller(IHttpContextAccessor http) : IAiCaller
{
    public bool IsAdmin => http.HttpContext?.User.FindFirstValue(ScribeWorksClaims.IS_ADMIN) == SessionPrincipal.IS_ADMIN_VALUE;

    public bool IsAdminInBrowser => IsAdmin && http.HttpContext is { } context && DeviceSessionClaim.Of(context.User) == null;
}
