using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.DeviceSessions;

namespace ScribeWorks.WebApi.Features.Accounts.Invites;

// The one place an invite's url is built (C2): SCRIBEWORKS_PUBLIC_URL when the server has one (read on every call), else the
// request's own origin, as device sign-in does.
[RegisterSingleton]
public sealed class InviteLinks(IConfiguration configuration)
{
    public const string INVITE_PATH = "/invite/";

    // origin is the request's own, "{scheme}://{host}".
    public string UrlFor(string origin, string token)
    {
        var baseUrl = configuration[DeviceSignIn.PUBLIC_URL_SETTING] is { Length: > 0 } publicUrl ? publicUrl : origin;
        return $"{baseUrl.TrimEnd('/')}{INVITE_PATH}{token}";
    }
}
