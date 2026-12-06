using System.Net;
using ScribeWorks.WebApi.Features.Agents.OAuth.Authorize;

namespace ScribeWorks.WebApi.Tests.Agents.OAuth.Authorize;

[TestFixture]
public class AuthorizeTests : OAuthFlowFixture
{
    private const string UNKNOWN_CLIENT = "no-such-client";

    [Test]
    public async Task Authorize_WithUnknownClient_Should400NoRedirect()
    {
        using var browser = Browser();

        var response = await browser.GetAsync(AuthorizeUrl(UNKNOWN_CLIENT));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        response.Headers.Location.ShouldBeNull();
    }

    [Test]
    public async Task Authorize_WithUnregisteredRedirect_Should400NoRedirect()
    {
        var client = await RegisterClientAsync();
        using var browser = Browser();

        var response = await browser.GetAsync(AuthorizeUrl(client.ClientId, redirect: "https://evil.example.com/steal"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        response.Headers.Location.ShouldBeNull();
    }

    [Test]
    public async Task Authorize_ShouldRedirectToConsentPage()
    {
        var client = await RegisterClientAsync();
        using var browser = Browser();

        var response = await browser.GetAsync(AuthorizeUrl(client.ClientId));

        response.StatusCode.ShouldBe(HttpStatusCode.Redirect);
        response.Headers.Location!.OriginalString.ShouldStartWith(OAuthRedirect.CONSENT_PATH);
    }

    [Test]
    public async Task Authorize_WithOtherResource_ShouldRedirectInvalidTargetToClient()
    {
        var client = await RegisterClientAsync();
        using var browser = Browser();

        var response = await browser.GetAsync(AuthorizeUrl(client.ClientId, resource: "https://other.example.com/mcp"));

        response.StatusCode.ShouldBe(HttpStatusCode.Redirect);
        var location = response.Headers.Location!.OriginalString;
        location.ShouldStartWith(REDIRECT);
        ParamOf(location, "error").ShouldBe("invalid_target");
        ParamOf(location, "state").ShouldBe("xyz");
    }

    [Test]
    public async Task Authorize_WithoutPkce_ShouldRedirectInvalidRequestToClient()
    {
        var client = await RegisterClientAsync();
        using var browser = Browser();

        var response = await browser.GetAsync($"/oauth/authorize?response_type=code&client_id={client.ClientId}&redirect_uri={Uri.EscapeDataString(REDIRECT)}&state=xyz");

        response.StatusCode.ShouldBe(HttpStatusCode.Redirect);
        ParamOf(response.Headers.Location!.OriginalString, "error").ShouldBe("invalid_request");
    }

    [Test]
    public async Task Authorize_WithWrongResponseType_ShouldRedirectUnsupportedToClient()
    {
        var client = await RegisterClientAsync();
        using var browser = Browser();

        var response = await browser.GetAsync(AuthorizeUrl(client.ClientId).Replace("response_type=code", "response_type=token", StringComparison.Ordinal));

        ParamOf(response.Headers.Location!.OriginalString, "error").ShouldBe("unsupported_response_type");
    }

    [Test]
    public async Task Authorize_WithExactResource_ShouldRedirectToConsentPage()
    {
        var client = await RegisterClientAsync();
        var mcp = await AgentConnectionsHelper.McpResourceAsync(this);
        using var browser = Browser();

        var response = await browser.GetAsync(AuthorizeUrl(client.ClientId, resource: mcp));

        response.Headers.Location!.OriginalString.ShouldStartWith(OAuthRedirect.CONSENT_PATH);
    }

    [Test]
    public async Task Authorize_WithUnknownScope_ShouldAskForReadAndRename()
    {
        var client = await RegisterClientAsync();
        var request = await AuthorizeAsync(client, scope: "everything");

        using var browser = Browser();
        var consent = await JsonOf(await browser.GetAsync($"/api/oauth/consent/{Uri.EscapeDataString(request)}"));

        consent["renameRequested"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task Authorize_WithReadScopeOnly_ShouldNotAskForRename()
    {
        var client = await RegisterClientAsync();
        var request = await AuthorizeAsync(client, scope: "read");

        using var browser = Browser();
        var consent = await JsonOf(await browser.GetAsync($"/api/oauth/consent/{Uri.EscapeDataString(request)}"));

        consent["renameRequested"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task Authorize_WithMalformedChallenge_ShouldRedirectInvalidRequestToClient()
    {
        var client = await RegisterClientAsync();
        using var browser = Browser();

        foreach (var challenge in new[] { "too-short", new string('a', 44), new string('a', 42) + "=", new string('a', 42) + "+" })
        {
            var url = AuthorizeUrl(client.ClientId).Replace($"code_challenge={Challenge}", $"code_challenge={Uri.EscapeDataString(challenge)}", StringComparison.Ordinal);

            var response = await browser.GetAsync(url);

            response.StatusCode.ShouldBe(HttpStatusCode.Redirect, challenge);
            ParamOf(response.Headers.Location!.OriginalString, "error").ShouldBe("invalid_request", challenge);
        }
    }

    [Test]
    public async Task Authorize_WithPlainChallengeMethod_ShouldRedirectInvalidRequestToClient()
    {
        var client = await RegisterClientAsync();
        using var browser = Browser();

        var response = await browser.GetAsync(AuthorizeUrl(client.ClientId).Replace("code_challenge_method=S256", "code_challenge_method=plain", StringComparison.Ordinal));

        ParamOf(response.Headers.Location!.OriginalString, "error").ShouldBe("invalid_request");
    }

    [Test]
    public async Task Authorize_WithLoopbackRedirectOnAnotherPort_ShouldRedirectToConsentPage()
    {
        // RedirectUriRules.Matches: an http loopback redirect matches on any port (RFC 8252 7.3), same host and path.
        var client = await RegisterClientAsync(redirect: "http://127.0.0.1:8123/callback");
        using var browser = Browser();

        var response = await browser.GetAsync(AuthorizeUrl(client.ClientId, redirect: "http://127.0.0.1:54321/callback"));

        response.StatusCode.ShouldBe(HttpStatusCode.Redirect);
        response.Headers.Location!.OriginalString.ShouldStartWith(OAuthRedirect.CONSENT_PATH);
    }

    [Test]
    public async Task Authorize_WithLoopbackRedirectOnAnotherPathOrHost_Should400NoRedirect()
    {
        var client = await RegisterClientAsync(redirect: "http://127.0.0.1:8123/callback");
        using var browser = Browser();

        foreach (var redirect in new[] { "http://127.0.0.1:54321/other", "http://localhost:8123/callback", "https://127.0.0.1:8123/callback" })
        {
            var response = await browser.GetAsync(AuthorizeUrl(client.ClientId, redirect: redirect));

            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest, redirect);
            response.Headers.Location.ShouldBeNull(redirect);
        }
    }

    [Test]
    public async Task Authorize_WithoutState_ShouldRedirectToConsentPageAndLeaveStateOutOfErrors()
    {
        var client = await RegisterClientAsync();
        using var browser = Browser();

        var ok = await browser.GetAsync(AuthorizeUrl(client.ClientId, state: null));
        var refused = await browser.GetAsync(AuthorizeUrl(client.ClientId, resource: "https://other.example.com/mcp", state: null));

        ok.StatusCode.ShouldBe(HttpStatusCode.Redirect);
        ok.Headers.Location!.OriginalString.ShouldStartWith(OAuthRedirect.CONSENT_PATH);
        var location = refused.Headers.Location!.OriginalString;
        ParamOf(location, "error").ShouldBe("invalid_target");
        location.ShouldNotContain("state=");
    }

    [Test]
    public async Task Authorize_WhenItRefusesWith400_ShouldSayNoStore()
    {
        using var browser = Browser();

        var response = await browser.GetAsync(AuthorizeUrl(UNKNOWN_CLIENT));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        response.Headers.CacheControl!.NoStore.ShouldBeTrue();
    }
}
