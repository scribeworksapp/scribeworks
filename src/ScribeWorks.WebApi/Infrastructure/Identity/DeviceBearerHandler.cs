using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;

namespace ScribeWorks.WebApi.Infrastructure.Identity;

// The DeviceBearer scheme. Nobody signs in with it yet: it never authenticates anyone, so a bearer request is signed out.
public sealed class DeviceBearerHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    // S1135 flags the marker below; it stands for a seam that is meant to stay open for now.
#pragma warning disable S1135
    // TODO: validate swd_ secrets against device sessions and sign the request in as that session's person
#pragma warning restore S1135
    protected override Task<AuthenticateResult> HandleAuthenticateAsync() => Task.FromResult(AuthenticateResult.NoResult());
}
