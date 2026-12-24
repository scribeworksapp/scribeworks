using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.DeviceSessions;
using ScribeWorks.WebApi.Infrastructure.Identity.Device;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// AG0009 asks for fields rather than the whole accessor, but the accessor is how a service reaches the request's principal.
#pragma warning disable AG0009
// Who is calling a voice command: the phone's own name when a phone calls, else "web". Events record it as their client.
[RegisterPerRequest]
public sealed class VoiceClients(IDeviceSessions sessions, IHttpContextAccessor http)
{
    private const string WEB_CLIENT = "web";

    public async Task<string> NameAsync(Guid userId)
    {
        var phones = await sessions.ListRowsAsync(userId, CurrentSessionId());
        return phones.FirstOrDefault(p => p.Current)?.DeviceName ?? WEB_CLIENT;
    }

    public Guid? CurrentSessionId() => http.HttpContext is { } context ? DeviceSessionClaim.Of(context.User) : null;
}
