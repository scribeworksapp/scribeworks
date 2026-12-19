using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Connections;
using ScribeWorks.WebApi.Features.Agents.OAuth.Stores;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.DeviceSessions;
using ScribeWorks.WebApi.Infrastructure.Identity;
namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// The AgentBearer scheme: an OAuth access token in the Authorization header, issued for the resource {public}/mcp. The token
// is checked on every request and never logged. The principal is the agent's person, with the same claims a cookie session
// carries (so ICurrentUser and IRecordingService work unchanged inside a tool) plus the connection, client name and scope. A
// missing or bad token gets 401 with the resource metadata URL, so a client can find the authorization server from the /mcp
// URL alone. A phone's swd_ device secret is refused without a lookup: it is never an access token.
//
// When SCRIBEWORKS_MCP_GATEWAY_EMAIL_HEADER is set, the raw request target's path is exactly /mcp, and the request carries
// that header, it is the person and any bearer is ignored. A blank, repeated or unusable header counts as no header, and the
// request falls back to the bearer check; a non-exact path ignores the header the same way.
//
// When SCRIBEWORKS_MCP_GATEWAY_AGENT_HEADER and SCRIBEWORKS_MCP_GATEWAY_AGENTS are both set, an exact /mcp request whose
// agent header names a mapped agent is that person and any bearer is ignored. A usable email header still wins. An unmapped,
// blank or repeated agent header is refused with 403 and never falls back to the bearer; a missing agent header falls back as
// for email. A non-exact path ignores the agent header.
//
// The stores are read in a scope of their own: the request's per-request services are built from the request's principal,
// and authentication runs before there is one.
public sealed class AgentBearerHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    IServiceScopeFactory scopes,
    McpGatewaySettings gateway)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string METADATA_PATH = "/.well-known/oauth-protected-resource/mcp";

    private const string BEARER_PREFIX = "Bearer ";

    private bool _tokenRefused;

    private bool _agentsOffRefused;

    private bool _gatewayConnectionUnavailable;

    private bool _gatewayForbidden;

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (gateway.EmailHeader is { } emailHeaderName && IsExactMcpRequestPath() && EmailFrom(emailHeaderName) is { } email)
        {
            return await AuthenticateGatewayAsync(email, McpGatewayClient.ClientName, gatewayPersonRefusedIsForbidden: false);
        }

        if (gateway.AgentMappingEnabled && IsExactMcpRequestPath())
        {
            var agentHeader = ResolveAgentHeader(gateway.AgentHeader!);
            if (agentHeader is AgentHeaderResolution.Mapped(var name, var agentEmail))
            {
                return await AuthenticateGatewayAsync(agentEmail, name, gatewayPersonRefusedIsForbidden: true);
            }
            if (agentHeader is AgentHeaderResolution.RefusedResolution)
            {
                _gatewayForbidden = true;
                return AuthenticateResult.Fail("The gateway agent is not allowed.");
            }
        }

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
        if (user.State == UserState.Approved)
        {
            await services.GetRequiredService<ILastSeen>().TouchAsync(user.Id);
        }
        var principal = SessionPrincipal.For(user, Scheme.Name);
        ((ClaimsIdentity)principal.Identity!).AddClaims(
        [
            new Claim(AgentClaims.CONNECTION_ID, agent.ConnectionId.ToString()),
            new Claim(AgentClaims.CLIENT_NAME, agent.ClientName),
            new Claim(AgentClaims.SCOPE, agent.Scope),
        ]);
        return AuthenticateResult.Success(new AuthenticationTicket(principal, Scheme.Name));
    }

    private async Task<AuthenticateResult> AuthenticateGatewayAsync(string email, string clientName, bool gatewayPersonRefusedIsForbidden)
    {
        await using var scope = scopes.CreateAsyncScope();
        var services = scope.ServiceProvider;
        if (!await services.GetRequiredService<IAgentAccessSwitch>().IsOnAsync())
        {
            _agentsOffRefused = true;
            return AuthenticateResult.Fail("Agent access is off on this server.");
        }
        var outcome = await services.GetRequiredService<IUserAccounts>().SignInThroughProxyAsync(email, null);
        if (outcome.Result != SignInResult.SignedIn || outcome.User is not { State: UserState.Approved } user)
        {
            if (gatewayPersonRefusedIsForbidden)
            {
                _gatewayForbidden = true;
            }
            else
            {
                Logger.LogInformation("MCP gateway refused user {UserId}: the account is not approved.", outcome.User?.Id);
            }
            return AuthenticateResult.Fail("The account cannot use MCP through the gateway.");
        }
        AgentConnectionView connection;
        try
        {
            connection = await services.GetRequiredService<IAgentConnections>().GetOrCreateGatewayAsync(user.Id);
        }
        catch (GatewayConnectionUnavailableException)
        {
            _gatewayConnectionUnavailable = true;
            return AuthenticateResult.Fail(GatewayConnectionUnavailableException.UserMessage);
        }
        await services.GetRequiredService<IAgentTokens>().TouchAsync(connection.Id);
        var principal = SessionPrincipal.For(user, Scheme.Name);
        ((ClaimsIdentity)principal.Identity!).AddClaims(
        [
            new Claim(AgentClaims.CONNECTION_ID, connection.Id.ToString()),
            new Claim(AgentClaims.CLIENT_NAME, clientName),
            new Claim(AgentClaims.SCOPE, McpGatewayClient.Scope),
        ]);
        return AuthenticateResult.Success(new AuthenticationTicket(principal, Scheme.Name));
    }

    // When agent mapping is on, a present but unmapped, blank or repeated agent header is refused; an absent header is not.
    private AgentHeaderResolution ResolveAgentHeader(string headerName)
    {
        var values = Request.Headers[headerName];
        if (values.Count == 0)
        {
            return AgentHeaderResolution.Absent;
        }
        if (values.Count != 1 || values[0]?.Trim() is not { Length: > 0 } trimmed)
        {
            Logger.LogWarning("MCP gateway refused the {Header} header: it was blank or sent more than once.", headerName);
            return new AgentHeaderResolution.RefusedResolution();
        }
        if (!gateway.Agents.TryGetValue(trimmed, out var mappedEmail))
        {
            Logger.LogWarning("MCP gateway refused agent {AgentName}: it is not mapped.", trimmed);
            return new AgentHeaderResolution.RefusedResolution();
        }
        return new AgentHeaderResolution.Mapped(trimmed, mappedEmail);
    }

    private abstract record AgentHeaderResolution
    {
        public static readonly AgentHeaderResolution Absent = new AbsentResolution();

        private sealed record AbsentResolution : AgentHeaderResolution;

        public sealed record RefusedResolution : AgentHeaderResolution;

        public sealed record Mapped(string AgentName, string Email) : AgentHeaderResolution;
    }

    private bool IsExactMcpRequestPath()
    {
        var rawTarget = Context.Features.Get<IHttpRequestFeature>()?.RawTarget;
        if (string.IsNullOrEmpty(rawTarget))
        {
            return false;
        }
        var path = rawTarget;
        var queryIndex = rawTarget.IndexOf('?', StringComparison.Ordinal);
        if (queryIndex >= 0)
        {
            path = rawTarget[..queryIndex];
        }
        return string.Equals(path, McpGatewaySettings.ExactRequestPath, StringComparison.Ordinal);
    }

    // The header's one usable email, or null when it is absent, blank, repeated or not an email. The value is never logged.
    private string? EmailFrom(string headerName)
    {
        var values = Request.Headers[headerName];
        if (values.Count == 0)
        {
            return null;
        }
        if (values.Count != 1 || values[0]?.Trim() is not { Length: > 0 } raw)
        {
            Logger.LogWarning("MCP gateway ignored the {Header} header: it was blank or sent more than once.", headerName);
            return null;
        }
        if (McpGatewayEmail.Parse(raw) is not { } normalised)
        {
            Logger.LogWarning("MCP gateway ignored the {Header} header: it is not a usable email.", headerName);
            return null;
        }
        return normalised;
    }

    // Never a redirect: 401 with the challenge RFC 9728 describes, plus error="invalid_token" when a token was refused.
    protected override async Task HandleChallengeAsync(AuthenticationProperties properties)
    {
        if (_agentsOffRefused)
        {
            Response.StatusCode = StatusCodes.Status403Forbidden;
            await Response.WriteAsJsonAsync(new AgentsOffBody(AgentsOffFilter.ERROR, AgentsOffFilter.MESSAGE));
            return;
        }
        if (_gatewayForbidden)
        {
            Response.StatusCode = StatusCodes.Status403Forbidden;
            return;
        }
        if (_gatewayConnectionUnavailable)
        {
            Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
            await Response.WriteAsJsonAsync(new GatewayUnavailableBody(GatewayConnectionUnavailableException.Error, GatewayConnectionUnavailableException.UserMessage));
            return;
        }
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

    private sealed record AgentsOffBody(string Error, string Message);

    private sealed record GatewayUnavailableBody(string Error, string Message);
}