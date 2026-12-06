using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.OAuth.Stores;
using ScribeWorks.WebApi.Features.DeviceSessions;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// The AgentBearer scheme: an OAuth access token in the Authorization header, issued for the resource {public}/mcp. The token
// is checked on every request and never logged. The principal is the agent's person, with the same claims a cookie session
// carries (so ICurrentUser and IRecordingService work unchanged inside a tool) plus the connection, client name and scope. A
// missing or bad token gets 401 with the resource metadata URL, so a client can find the authorization server from the /mcp
// URL alone. A phone's swd_ device secret is refused without a lookup: it is never an access token.
//
// The stores are read in a scope of their own: the request's per-request services are built from the request's principal,
// and authentication runs before there is one.
public sealed class AgentBearerHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    IServiceScopeFactory scopes)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string METADATA_PATH = "/.well-known/oauth-protected-resource/mcp";

    private const string BEARER_PREFIX = "Bearer ";

    private bool _tokenRefused;

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var header = Request.Headers.Authorization.ToString();
        if (!header.StartsWith(BEARER_PREFIX, StringComparison.OrdinalIgnoreCase) || header[BEARER_PREFIX.Length..].Trim() is not { Length: > 0 } token)
        {
            return AuthenticateResult.NoResult();
        }
        if (DeviceSecrets.IsDeviceSecret(token))
        {
            return Refused();
        }
        await using var scope = scopes.CreateAsyncScope();
        var services = scope.ServiceProvider;
        var agent = await services.GetRequiredService<IAgentTokens>().ValidateAsync(token, services.GetRequiredService<IPublicUrls>().Mcp);
        var user = agent == null ? null : await services.GetRequiredService<IUserAccounts>().FindAsync(agent.UserId);
        if (agent == null || user == null)
        {
            return Refused();
        }
        await services.GetRequiredService<IAgentTokens>().TouchAsync(agent.ConnectionId);
        var principal = SessionPrincipal.For(user, Scheme.Name);
        ((ClaimsIdentity)principal.Identity!).AddClaims(
        [
            new Claim(AgentClaims.CONNECTION_ID, agent.ConnectionId.ToString()),
            new Claim(AgentClaims.CLIENT_NAME, agent.ClientName),
            new Claim(AgentClaims.SCOPE, agent.Scope),
        ]);
        return AuthenticateResult.Success(new AuthenticationTicket(principal, Scheme.Name));
    }

    // Never a redirect: 401 with the challenge RFC 9728 describes, plus error="invalid_token" when a token was refused.
    protected override async Task HandleChallengeAsync(AuthenticationProperties properties)
    {
        await using var scope = scopes.CreateAsyncScope();
        var challenge = $"Bearer resource_metadata=\"{scope.ServiceProvider.GetRequiredService<IPublicUrls>().Base}{METADATA_PATH}\"";
        if (_tokenRefused)
        {
            challenge += ", error=\"invalid_token\"";
        }
        Response.StatusCode = StatusCodes.Status401Unauthorized;
        Response.Headers.Append(HeaderNames.WWWAuthenticate, challenge);
    }

    private AuthenticateResult Refused()
    {
        _tokenRefused = true;
        return AuthenticateResult.Fail("The access token is unknown, expired, revoked or for another resource.");
    }
}
