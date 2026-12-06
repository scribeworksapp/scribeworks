using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Agents.OAuth.Authorize;

[TestFixture]
public class ConsentTests : OAuthFlowFixture
{
    [SetUp]
    public Task SwitchOn() => SwitchAsync(true);

    [Test]
    public async Task Consent_WhenSignedOut_ShouldSaySignInAndNameTheAgent()
    {
        var request = await AuthorizeAsync(await RegisterClientAsync());
        using var browser = Browser();

        var view = await JsonOf(await browser.GetAsync(ConsentUrl(request)));

        ContractShape.AssertMatches(view, "agents/consent-sign-in.json");
        view["state"]!.GetValue<string>().ShouldBe("signIn");
        view["clientName"]!.GetValue<string>().ShouldBe(CLIENT_NAME);
        view["clientSite"]!.GetValue<string>().ShouldBe(CLIENT_SITE);
        view["returnsTo"]!.GetValue<string>().ShouldBe(CLIENT_SITE);
        view["signInUrl"]!.GetValue<string>().ShouldBe($"/api/auth/google?returnTo={Uri.EscapeDataString("/oauth/consent?request=" + Uri.EscapeDataString(request))}");
    }

    [Test]
    public async Task Consent_WhenSignedOut_ShouldHaveASignInUrlTheSignInRulesKeep()
    {
        var request = await AuthorizeAsync(await RegisterClientAsync());
        using var browser = Browser();
        var view = await JsonOf(await browser.GetAsync(ConsentUrl(request)));

        var returnTo = ParamOf("https://x.example" + view["signInUrl"]!.GetValue<string>(), "returnTo");

        returnTo.ShouldBe("/oauth/consent?request=" + Uri.EscapeDataString(request));
        Infrastructure.Identity.Google.ReturnTo.LocalOrHome(returnTo).ShouldBe(returnTo);
    }

    [Test]
    public async Task Consent_WhenPending_ShouldSayWaiting()
    {
        var request = await AuthorizeAsync(await RegisterClientAsync());
        using var browser = Browser(await TestUsers.PendingAsync("consent-waiting@example.test"));

        var view = await JsonOf(await browser.GetAsync(ConsentUrl(request)));

        ContractShape.AssertMatches(view, "agents/consent-waiting.json");
        view["state"]!.GetValue<string>().ShouldBe("waiting");
        view["deniedUrl"]!.GetValue<string>().ShouldStartWith(REDIRECT);
        ParamOf(view["deniedUrl"]!.GetValue<string>(), "error").ShouldBe("access_denied");
        ParamOf(view["deniedUrl"]!.GetValue<string>(), "state").ShouldBe("xyz");
    }

    [Test]
    public async Task Consent_WhenPendingPersonPostsAllow_Should403AndSaveNothing()
    {
        var request = await AuthorizeAsync(await RegisterClientAsync());
        const string email = "consent-pending-post@example.test";
        using var browser = Browser(await TestUsers.PendingAsync(email));

        var response = await browser.PostAsJsonAsync(ConsentUrl(request), new { allow = true, rename = true });

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await AgentConnectionsHelper.ListConnectionsAsync(this, await TestUsers.ApprovedAsync(email))).ShouldBeEmpty();
    }

    [Test]
    public async Task Consent_WhenSwitchOff_ShouldSayAgentsOff()
    {
        var request = await AuthorizeAsync(await RegisterClientAsync());
        using var browser = Browser(await AllowedAsync("consent-off@example.test"));
        await SwitchAsync(false);

        var view = await JsonOf(await browser.GetAsync(ConsentUrl(request)));

        ContractShape.AssertMatches(view, "agents/consent-agents-off.json");
        view["state"]!.GetValue<string>().ShouldBe("agentsOff");
        ParamOf(view["deniedUrl"]!.GetValue<string>(), "error").ShouldBe("access_denied");
    }

    [Test]
    public async Task Consent_WhenExpired_ShouldSayGone()
    {
        var request = await AuthorizeAsync(await RegisterClientAsync());
        using var browser = Browser(await AllowedAsync("consent-expired@example.test"));
        Clock.Advance(TimeSpan.FromMinutes(11));

        var view = await JsonOf(await browser.GetAsync(ConsentUrl(request)));

        ContractShape.AssertMatches(view, "agents/consent-gone.json");
        view["state"]!.GetValue<string>().ShouldBe("gone");
    }

    [Test]
    public async Task Consent_WhenUnknownRequest_ShouldSayGone()
    {
        using var browser = Browser();

        var view = await JsonOf(await browser.GetAsync(ConsentUrl("no-such-request")));

        view["state"]!.GetValue<string>().ShouldBe("gone");
    }

    [Test]
    public async Task Consent_Ready_ShouldMatchGolden()
    {
        var request = await AuthorizeAsync(await RegisterClientAsync());
        using var browser = Browser(await AllowedAsync("consent-ready@example.test"));

        var view = await JsonOf(await browser.GetAsync(ConsentUrl(request)));

        ContractShape.AssertMatches(view, "agents/consent-ready.json");
        view["state"]!.GetValue<string>().ShouldBe("ready");
        view["signedInAs"]!["email"]!.GetValue<string>().ShouldBe("consent-ready@example.test");
        view["renameRequested"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task Consent_Read_ShouldNotUseTheRequestUp()
    {
        var request = await AuthorizeAsync(await RegisterClientAsync());
        using var browser = Browser(await AllowedAsync("consent-reread@example.test"));

        await browser.GetAsync(ConsentUrl(request));
        var view = await JsonOf(await browser.GetAsync(ConsentUrl(request)));

        view["state"]!.GetValue<string>().ShouldBe("ready");
    }

    [Test]
    public async Task Allow_WithRename_ShouldGrantReadRename()
    {
        var granted = await AllowAsync("allow-rename@example.test", rename: true);

        granted.Scope.ShouldBe("read rename");
    }

    [Test]
    public async Task Allow_WithRenameUnticked_ShouldGrantReadOnly()
    {
        var granted = await AllowAsync("allow-read@example.test", rename: false);

        granted.Scope.ShouldBe("read");
    }

    [Test]
    public async Task Allow_WhenRenameWasNotRequested_ShouldGrantReadOnlyEvenIfTicked()
    {
        var granted = await AllowAsync("allow-norename@example.test", rename: true, scope: "read");

        granted.Scope.ShouldBe("read");
    }

    [Test]
    public async Task Allow_ShouldIssueACodeBoundToTheConnectionAndPerson()
    {
        const string email = "allow-bound@example.test";

        var granted = await AllowAsync(email, rename: true);

        var connections = await AgentConnectionsHelper.ListConnectionsAsync(this, email);
        connections.Count.ShouldBe(1);
        granted.ConnectionId.ShouldBe(connections[0].Id);
        connections[0].ClientName.ShouldBe(CLIENT_NAME);
        connections[0].ClientSite.ShouldBe(CLIENT_SITE);
    }

    [Test]
    public async Task Allow_ShouldReplaceSameClientsEarlierConnection()
    {
        const string email = "allow-replace@example.test";

        await AllowAsync(email, rename: true);
        var second = await AllowAsync(email, rename: false);

        var connections = await AgentConnectionsHelper.ListConnectionsAsync(this, email);
        connections.Count.ShouldBe(1);
        connections[0].Id.ShouldBe(second.ConnectionId);
        connections[0].Scope.ShouldBe("read");
    }

    [Test]
    public async Task Deny_ShouldRedirectAccessDeniedAndSaveNothing()
    {
        const string email = "deny@example.test";
        var client = await RegisterClientAsync();
        var request = await AuthorizeAsync(client);
        using var browser = Browser(await AllowedAsync(email));

        var response = await browser.PostAsJsonAsync(ConsentUrl(request), new { allow = false });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var redirect = (await JsonOf(response))["redirectUrl"]!.GetValue<string>();
        redirect.ShouldStartWith(REDIRECT);
        ParamOf(redirect, "error").ShouldBe("access_denied");
        ParamOf(redirect, "state").ShouldBe("xyz");
        ParamOf(redirect, "code").ShouldBeEmpty();
        (await AgentConnectionsHelper.ListConnectionsAsync(this, email)).ShouldBeEmpty();
    }

    [Test]
    public async Task Allow_Twice_Should404ConsentGone()
    {
        var request = await AuthorizeAsync(await RegisterClientAsync());
        using var browser = Browser(await AllowedAsync("allow-twice@example.test"));
        (await browser.PostAsJsonAsync(ConsentUrl(request), new { allow = true, rename = true })).StatusCode.ShouldBe(HttpStatusCode.OK);

        var again = await browser.PostAsJsonAsync(ConsentUrl(request), new { allow = true, rename = true });

        again.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await JsonOf(again))["error"]!.GetValue<string>().ShouldBe("consent_gone");
    }

    [Test]
    public async Task Allow_WhenUnknownRequest_Should404ConsentGone()
    {
        using var browser = Browser(await AllowedAsync("allow-unknown@example.test"));

        var response = await browser.PostAsJsonAsync(ConsentUrl("no-such-request"), new { allow = true, rename = true });

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await JsonOf(response))["error"]!.GetValue<string>().ShouldBe("consent_gone");
    }

    [Test]
    public async Task Allow_WhenSwitchOff_Should409()
    {
        const string email = "allow-off@example.test";
        var request = await AuthorizeAsync(await RegisterClientAsync());
        using var browser = Browser(await AllowedAsync(email));
        await SwitchAsync(false);

        var response = await browser.PostAsJsonAsync(ConsentUrl(request), new { allow = true, rename = true });

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await JsonOf(response))["error"]!.GetValue<string>().ShouldBe("agents_off");
        (await AgentConnectionsHelper.ListConnectionsAsync(this, email)).ShouldBeEmpty();
    }

    [Test]
    public async Task Allow_WhenSignedOut_Should401()
    {
        var request = await AuthorizeAsync(await RegisterClientAsync());
        using var browser = Browser();

        var response = await browser.PostAsJsonAsync(ConsentUrl(request), new { allow = true, rename = true });

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Allow_ShouldNotLetAnotherPersonReuseTheGrant()
    {
        var request = await AuthorizeAsync(await RegisterClientAsync());
        using var browser = Browser(await AllowedAsync("allow-owner@example.test"));
        await browser.PostAsJsonAsync(ConsentUrl(request), new { allow = true, rename = true });
        using var other = Browser(await AllowedAsync("allow-other@example.test"));

        var response = await other.PostAsJsonAsync(ConsentUrl(request), new { allow = true, rename = true });

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    // Allows as the person, then redeems the code as the token endpoint will: that shows what was granted.
    private async Task<Features.Agents.OAuth.Stores.CodeGrant> AllowAsync(string email, bool rename, string? scope = null)
    {
        var client = await RegisterClientAsync();
        var request = await AuthorizeAsync(client, scope);
        using var browser = Browser(await AllowedAsync(email));

        var response = await browser.PostAsJsonAsync(ConsentUrl(request), new { allow = true, rename });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var redirect = (await JsonOf(response))["redirectUrl"]!.GetValue<string>();
        redirect.ShouldStartWith(REDIRECT);
        ParamOf(redirect, "state").ShouldBe("xyz");
        var grant = await AgentConnectionsHelper.RedeemAsync(this, ParamOf(redirect, "code"), VERIFIER, REDIRECT, client.ClientId);
        grant.ShouldNotBeNull();
        return grant;
    }

    private static string ConsentUrl(string request) => $"/api/oauth/consent/{Uri.EscapeDataString(request)}";
}
