using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc.Testing;

namespace ScribeWorks.WebApi.Tests.Identity.Google;

// C1's sign-in outcomes: the sign-up mode, the allowed domains and the bootstrap admin, through the whole Google trip. The
// fixture's own host is invite only and lets acme.example in; the approval-mode tests build a host of their own.
[TestFixture]
public class SignUpModeTests : GoogleSignInFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new(base.ExtraConfig)
    {
        ["SCRIBEWORKS_SIGNUP_ENABLED"] = "false",
        ["SCRIBEWORKS_ALLOWED_DOMAINS"] = "Acme.example, other.example",
    };

    [Test]
    public async Task SignIn_WhenInviteOnlyAndUninvited_ShouldRedirectNotInvitedAndCreateNoOne()
    {
        using var browser = Browser();

        using var response = await SignInAsync(browser, "sub-uninvited", " Uninvited@Stranger.test ");

        response.Headers.Location!.OriginalString.ShouldBe("/sign-in?error=not_invited&returnTo=%2Frecordings&email=uninvited%40stranger.test");
        await ShouldHaveNoSessionAsync(browser);
        var people = (await Client.GetFromJsonAsync<JsonNode>("/api/admin/people"))!["people"]!.AsArray();
        people.Select(p => p!["email"]!.GetValue<string>()).ShouldNotContain("uninvited@stranger.test");
    }

    [Test]
    public async Task SignIn_WhenInviteOnlyAndPersonAlreadyExists_ShouldStillSignIn()
    {
        var email = await TestUsers.ApprovedAsync("existing@stranger.test");
        using var browser = Browser();

        using var response = await SignInAsync(browser, "sub-existing", email);

        response.Headers.Location!.OriginalString.ShouldBe("/recordings");
        (await MeAsync(browser)).GetProperty("state").GetString().ShouldBe("approved");
    }

    [Test]
    public async Task SignIn_WhenDomainAllowed_ShouldBeApprovedMember()
    {
        using var browser = Browser();

        using var response = await SignInAsync(browser, "sub-domain", "Mia.Chen@ACME.example");

        response.Headers.Location!.OriginalString.ShouldBe("/recordings");
        var me = await MeAsync(browser);
        me.GetProperty("state").GetString().ShouldBe("approved");
        me.GetProperty("isAdmin").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task SignIn_WhenDomainOnlyEndsLikeAllowedOne_ShouldNotBeLetIn()
    {
        using var browser = Browser();

        using var response = await SignInAsync(browser, "sub-lookalike", "mia@notacme.example");

        response.Headers.Location!.OriginalString.ShouldStartWith("/sign-in?error=not_invited");
    }

    [Test]
    public async Task SignIn_WhenApprovalModeAndOtherDomain_ShouldBePending()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        await using var host = HostOf(dbPath, "approval.admin@example.test", inviteOnly: false);
        using var browser = BrowserOn(host);

        using var response = await SignInAsync(browser, "sub-approval", "someone@stranger.test");

        response.Headers.Location!.OriginalString.ShouldBe("/recordings");
        (await MeAsync(browser)).GetProperty("state").GetString().ShouldBe("pending");
        await host.DisposeAsync();
        TestAppFactory.DeleteDatabase(dbPath);
    }

    [Test]
    public async Task SignIn_WhenApprovalModeAndAllowedDomain_ShouldBeApproved()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        await using var host = HostOf(dbPath, "approval.admin@example.test", inviteOnly: false);
        using var browser = BrowserOn(host);

        using var response = await SignInAsync(browser, "sub-approval-domain", "raj@acme.example");

        response.Headers.Location!.OriginalString.ShouldBe("/recordings");
        (await MeAsync(browser)).GetProperty("state").GetString().ShouldBe("approved");
        await host.DisposeAsync();
        TestAppFactory.DeleteDatabase(dbPath);
    }

    [Test]
    public async Task SignIn_WhenInviteOnlyAndBootstrapAdmin_ShouldBeAdmin()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        await using var host = HostOf(dbPath, "boot.admin@stranger.test", inviteOnly: true);
        using var browser = BrowserOn(host);

        using var response = await SignInAsync(browser, "sub-boot", "Boot.Admin@Stranger.test");

        response.Headers.Location!.OriginalString.ShouldBe("/recordings");
        var me = await MeAsync(browser);
        me.GetProperty("state").GetString().ShouldBe("approved");
        me.GetProperty("isAdmin").GetBoolean().ShouldBeTrue();
        await host.DisposeAsync();
        TestAppFactory.DeleteDatabase(dbPath);
    }

    private WebApplicationFactory<ApiMarker> HostOf(string dbPath, string adminEmail, bool inviteOnly)
    {
        var config = new Dictionary<string, string?>(base.ExtraConfig) { ["SCRIBEWORKS_ALLOWED_DOMAINS"] = "acme.example" };
        if (inviteOnly)
        {
            config["SCRIBEWORKS_SIGNUP_ENABLED"] = "false";
        }
        return TestAppFactory.Create(dbPath, adminEmail, Clock, config, NamedHandlers);
    }
}
