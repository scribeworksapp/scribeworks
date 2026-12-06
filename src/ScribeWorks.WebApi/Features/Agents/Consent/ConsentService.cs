using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Connections;
using ScribeWorks.WebApi.Features.Agents.Consent.Views;
using ScribeWorks.WebApi.Features.Agents.OAuth;
using ScribeWorks.WebApi.Features.Agents.OAuth.Authorize;
using ScribeWorks.WebApi.Features.Agents.OAuth.Stores;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Agents.Consent;

// The person's answer to an authorize request (C2). Showing it reads the request without using it up (FindAsync applies the
// same rules as ConsumeAsync). Answering consumes it, once: allow connects the agent with what was granted and issues a code
// bound to that connection, deny sends access_denied and saves nothing. Either way the client gets its state back.
[RegisterPerRequest(For = typeof(IConsentService))]
public sealed class ConsentService(
    IOAuthRequests requests,
    IOAuthClients clients,
    IOAuthCodes codes,
    IAgentConnections connections,
    IAgentAccessSwitch agentSwitch,
    IUserAccounts accounts) : IConsentService
{
    private const string SIGN_IN_PATH = "/api/auth/google?returnTo=";
    private const string CONSENT_PATH = "/oauth/consent?request=";

    public async Task<ConsentView> GetAsync(string requestId)
    {
        var pending = await requests.FindAsync(requestId);
        var client = pending == null ? null : await clients.FindAsync(pending.ClientId);
        if (pending == null || client == null)
        {
            return new ConsentView(ConsentState.Gone, null, null, null, false, null, null, null);
        }
        var user = await accounts.FindCurrentAsync();
        var returnsTo = ReturnsToLabel.Of(pending.RedirectUri);
        var rename = AsksForRename(pending);
        var denied = DeniedUrl(pending);
        var me = user == null ? null : new SignedInAsView(user.Name, user.Email, user.PhotoUrl);
        if (user == null)
        {
            return new ConsentView(ConsentState.SignIn, client.ClientName, client.Site, returnsTo, rename, SignInUrl(requestId), null, null);
        }
        if (user.State != UserState.Approved)
        {
            return new ConsentView(ConsentState.Waiting, client.ClientName, client.Site, returnsTo, rename, null, me, denied);
        }
        if (!await agentSwitch.IsOnAsync())
        {
            return new ConsentView(ConsentState.AgentsOff, client.ClientName, client.Site, returnsTo, rename, null, null, denied);
        }
        return new ConsentView(ConsentState.Ready, client.ClientName, client.Site, returnsTo, rename, null, me, null);
    }

    public async Task<ConsentDecisionView> DecideAsync(string requestId, ConsentDecisionRequest decision)
    {
        if (!await agentSwitch.IsOnAsync())
        {
            throw new ConflictException("agents_off");
        }
        var user = await accounts.FindCurrentAsync() ?? throw new NotFoundException("consent_gone");
        var pending = await requests.ConsumeAsync(requestId) ?? throw new NotFoundException("consent_gone");
        if (!decision.Allow)
        {
            return new ConsentDecisionView(DeniedUrl(pending));
        }
        var connection = await connections.CreateAsync(user.Id, pending.ClientId, GrantedScope(pending, decision));
        var code = await codes.IssueAsync(pending.ClientId, user.Id, connection.Id, pending.RedirectUri, pending.CodeChallenge, connection.Scope, pending.Resource);
        return new ConsentDecisionView(OAuthRedirect.To(pending.RedirectUri, ("code", code), ("state", pending.State)));
    }

    // Read, plus rename only when the request asked for it and the person left it ticked (D13).
    private static string GrantedScope(PendingAuthorization pending, ConsentDecisionRequest decision)
        => AsksForRename(pending) && decision.Rename == true ? OAuthScopes.ALL : OAuthScopes.READ;

    private static bool AsksForRename(PendingAuthorization pending)
        => pending.Scope.Split(' ').Contains(OAuthScopes.RENAME);

    private static string DeniedUrl(PendingAuthorization pending)
        => OAuthRedirect.To(pending.RedirectUri, ("error", "access_denied"), ("state", pending.State));

    private static string SignInUrl(string requestId) => SIGN_IN_PATH + Uri.EscapeDataString(CONSENT_PATH + Uri.EscapeDataString(requestId));
}
