using System.Net.Mime;
using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.DeviceSessions;
using ScribeWorks.WebApi.Features.DeviceSessions.Data;
using ScribeWorks.WebApi.Features.Live.Access;
using ScribeWorks.WebApi.Infrastructure.Identity.Device;

namespace ScribeWorks.WebApi.Infrastructure.Identity;

// The DeviceBearer scheme: the session a phone's swd_ secret names (the Authorization header, or the access_token query on
// /hubs only; see DeviceBearer.SecretOf), checked on every request, never logged. A live session of a person who is not
// rejected signs the request in as that person (sub), with the same claims as a cookie session plus the session's id, and
// is touched (at most once a minute, sliding its 90 days). An expired session is ended as expired the first time it is
// seen, and a session whose person is now rejected is ended as accessChanged; either answers 401 session_ended, as does an
// ended one. A secret that names nothing answers 401 not_signed_in.
//
// The store is read in a scope of its own: the request's per-request services are built from the request's principal, and
// authentication runs before there is one.
public sealed class DeviceBearerHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    IServiceScopeFactory scopes,
    HubConnections hubConnections,
    HubClosingConnections closingHubConnections)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SESSION_ENDED = "session_ended";

    private string _refusal = AuthSetup.NOT_SIGNED_IN;

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var secret = DeviceBearer.SecretOf(Request) ?? "";
        if (!DeviceSecrets.IsDeviceSecret(secret))
        {
            return AuthenticateResult.Fail("The bearer is not a device secret.");
        }
        await using var scope = scopes.CreateAsyncScope();
        var sessions = scope.ServiceProvider.GetRequiredService<IDeviceSessions>();
        var session = await sessions.FindBySecretAsync(secret);
        if (session == null)
        {
            return AuthenticateResult.Fail("The device secret names no session.");
        }
        if (!sessions.IsLive(session))
        {
            if (session.EndedAt == null)
            {
                await sessions.EndAsync(session.Id, DeviceSessionEndReason.Expired);
            }
            var closingPoll = AuthenticateClosingHubPoll(session.Id);
            return closingPoll ?? Ended();
        }
        var user = await scope.ServiceProvider.GetRequiredService<IUserAccounts>().FindAsync(session.UserId);
        if (user == null || user.State == UserState.Rejected)
        {
            await sessions.EndAsync(session.Id, DeviceSessionEndReason.AccessChanged);
            return Ended();
        }
        await sessions.TouchAsync(session);
        var principal = SessionPrincipal.For(user, Scheme.Name);
        ((ClaimsIdentity)principal.Identity!).AddClaim(new Claim(DeviceSessionClaim.TYPE, session.Id.ToString()));
        return AuthenticateResult.Success(new AuthenticationTicket(principal, Scheme.Name));
    }

    // Never a redirect, as the cookie scheme: 401 with session_ended or not_signed_in.
    protected override Task HandleChallengeAsync(AuthenticationProperties properties) => WriteErrorAsync(StatusCodes.Status401Unauthorized, _refusal);

    protected override Task HandleForbiddenAsync(AuthenticationProperties properties) => WriteErrorAsync(StatusCodes.Status403Forbidden, AuthSetup.NOT_ALLOWED);

    // Long-polling opens a connection with one request and polls on others. When the hub aborts a connection because its
    // session ended (contract L3), the next poll can arrive before the client sees the abort; it must close cleanly (204),
    // not as 401 session_ended on a brand-new request.
    private AuthenticateResult? AuthenticateClosingHubPoll(Guid sessionId)
    {
        if (!Request.Path.StartsWithSegments("/hubs", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }
        var connectionToken = Request.Query["id"].SingleOrDefault();
        if (string.IsNullOrEmpty(connectionToken))
        {
            return null;
        }
        ClaimsPrincipal? caller = hubConnections.TryGet(connectionToken, out var connection) ? connection.User : null;
        if (caller is null && !closingHubConnections.TryAuthenticate(connectionToken, sessionId, out caller))
        {
            return null;
        }
        if (caller is null || DeviceSessionClaim.Of(caller) != sessionId)
        {
            return null;
        }
        return AuthenticateResult.Success(new AuthenticationTicket(caller, Scheme.Name));
    }

    private AuthenticateResult Ended()
    {
        _refusal = SESSION_ENDED;
        return AuthenticateResult.Fail("The device session has ended.");
    }

    private Task WriteErrorAsync(int status, string error)
    {
        Response.StatusCode = status;
        Response.ContentType = MediaTypeNames.Application.Json;
        return Response.WriteAsJsonAsync(new ErrorResponse(error), Context.RequestAborted);
    }
}
