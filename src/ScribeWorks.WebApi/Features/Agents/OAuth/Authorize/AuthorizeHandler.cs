using Agoda.IoC.Core;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Agents.OAuth.Stores;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Agents.OAuth.Authorize;

// The first leg of the authorization code flow. The client and its redirect URI (exact, or on loopback http any port,
// RFC 8252 7.3; the request keeps the URI as sent, so the token endpoint matches that one) are checked first: until both
// are known good, an error is a 400 page and never a redirect (RFC 6749 4.1.2.1). After that, a protocol error goes back
// to the client as error= on its redirect URI. Otherwise the request is saved and the browser goes to the consent page,
// which signs the person in if need be: authorize itself is anonymous and the request belongs to nobody yet.
[RegisterPerRequest(Concrete = true)]
public class AuthorizeHandler(IOAuthClients clients, IOAuthRequests requests, IPublicUrls urls)
{
    private const string CONSENT_PATH = "/oauth/consent?request=";

    public async Task<IActionResult> HandleAsync(AuthorizeQuery query)
    {
        var client = string.IsNullOrEmpty(query.ClientId) ? null : await clients.FindAsync(query.ClientId);
        if (client == null)
        {
            return ErrorPage("This agent isn't registered with ScribeWorks (unknown client_id). Go back to the agent and connect again.");
        }
        if (query.RedirectUri == null || !RedirectUriRules.Matches(client.RedirectUris, query.RedirectUri))
        {
            return ErrorPage("The redirect_uri doesn't match one the agent registered, so ScribeWorks won't send you back to it.");
        }
        var redirectUri = query.RedirectUri;
        if (Problem(query) is { } problem)
        {
            return new RedirectResult(OAuthRedirect.To(redirectUri, ("error", problem.Error), ("error_description", problem.Description), ("state", query.State)));
        }
        var requestId = await requests.CreateAsync(new PendingAuthorization(
            client.ClientId, redirectUri, query.State, query.CodeChallenge!, ScopeOf(query.Scope), urls.Mcp));
        return new RedirectResult(CONSENT_PATH + Uri.EscapeDataString(requestId));
    }

    // A missing scope, or one with no scope we know, asks for everything; otherwise only the known ones asked for.
    private static string ScopeOf(string? requested)
    {
        var asked = (requested ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var known = new[] { OAuthScopes.READ, OAuthScopes.RENAME }.Where(asked.Contains).ToArray();
        return known.Length == 0 ? OAuthScopes.ALL : string.Join(' ', known.Prepend(OAuthScopes.READ).Distinct());
    }

    private (string Error, string Description)? Problem(AuthorizeQuery query)
    {
        if (query.ResponseType != "code")
        {
            return ("unsupported_response_type", "Only response_type=code is supported.");
        }
        if (query.CodeChallengeMethod != "S256" || !IsS256Challenge(query.CodeChallenge))
        {
            return ("invalid_request", "PKCE is required: send code_challenge with code_challenge_method=S256.");
        }
        // A client that leaves resource out gets the one resource there is; one that names another is refused.
        if (query.Resource != null && query.Resource != urls.Mcp)
        {
            return ("invalid_target", $"The only resource is {urls.Mcp}.");
        }
        return null;
    }

    // base64url of a SHA-256 hash: 43 characters, no padding.
    private static bool IsS256Challenge(string? challenge)
        => challenge is { Length: 43 } && challenge.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_');

    private static ContentResult ErrorPage(string message)
        => new() { StatusCode = StatusCodes.Status400BadRequest, ContentType = "text/plain; charset=utf-8", Content = message };
}
