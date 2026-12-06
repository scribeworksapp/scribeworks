using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Infrastructure.Identity.Google;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Identity.Google;

namespace ScribeWorks.WebApi.Tests.Invites;

// C2's accept rule: signing in through an invite link (GET /api/auth/google?invite=<token>).
[TestFixture]
public class InviteAcceptTests : GoogleSignInFixture
{
    [Test]
    public async Task Invite_WhenAcceptedWithMatchingGoogleEmail_ShouldApproveWithRoleAndUseInvite()
    {
        var link = await InviteAsync("accept-admin@example.test", "admin");
        using var browser = Browser();

        using var response = await SignInWithInviteAsync(browser, "sub-accept", " Accept-Admin@Example.test ", InviteHelpers.TokenOf(link));

        response.Headers.Location!.OriginalString.ShouldBe("/");
        var me = await MeAsync(browser);
        me.GetProperty("state").GetString().ShouldBe("approved");
        me.GetProperty("isAdmin").GetBoolean().ShouldBeTrue();
        (await InviteStatusAsync(link)).ShouldBe(HttpStatusCode.Gone);
        var open = (await Client.GetFromJsonAsync<JsonNode>("/api/admin/people"))!["invites"]!.AsArray();
        open.Select(i => i!["email"]!.GetValue<string>()).ShouldNotContain("accept-admin@example.test");
    }

    [Test]
    public async Task Invite_WhenAdminInviteAcceptedByPendingPerson_ShouldBeApprovedAdmin()
    {
        var email = await TestUsers.PendingAsync("pending-admin-invitee@example.test");
        var link = await InviteAsync(email, "admin");
        using var browser = Browser();

        await SignInWithInviteAsync(browser, "sub-pending-admin", email, InviteHelpers.TokenOf(link));

        var me = await MeAsync(browser);
        me.GetProperty("state").GetString().ShouldBe("approved");
        me.GetProperty("isAdmin").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task Invite_WhenAccepted_ShouldLeaveItUsed()
    {
        var link = await InviteAsync("left-used@example.test", "member");
        using var browser = Browser();

        await SignInWithInviteAsync(browser, "sub-left-used", "left-used@example.test", InviteHelpers.TokenOf(link));

        using var lookup = await AnonymousClient.GetAsync($"/api/invites/{InviteHelpers.TokenOf(link)}");
        lookup.StatusCode.ShouldBe(HttpStatusCode.Gone);
        (await lookup.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("invite_used");
    }

    [Test]
    public async Task Invite_WhenReissuedBeforeAccepting_ShouldRedirectNotFound()
    {
        var link = await InviteAsync("reissued@example.test", "member");
        var oldToken = InviteHelpers.TokenOf(link);
        await Client.PostAsync($"/api/admin/invites/{link["inviteId"]!.GetValue<string>()}/link", null);
        using var browser = Browser();

        using var response = await SignInWithInviteAsync(browser, "sub-reissued", "reissued@example.test", oldToken);

        response.Headers.Location!.OriginalString.ShouldBe($"/invite/{oldToken}?error=invite_not_found");
        await ShouldHaveNoSessionAsync(browser);
    }

    [Test]
    public async Task Invite_WhenMemberRoleAccepted_ShouldBeMember()
    {
        var link = await InviteAsync("accept-member@example.test", "member");
        using var browser = Browser();

        await SignInWithInviteAsync(browser, "sub-member", "accept-member@example.test", InviteHelpers.TokenOf(link));

        var me = await MeAsync(browser);
        me.GetProperty("state").GetString().ShouldBe("approved");
        me.GetProperty("isAdmin").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task Invite_WhenPendingPersonAccepts_ShouldApprove()
    {
        var email = await TestUsers.PendingAsync("pending-invitee@example.test");
        var link = await InviteAsync(email, "member");
        using var browser = Browser();

        using var response = await SignInWithInviteAsync(browser, "sub-pending-invitee", email, InviteHelpers.TokenOf(link));

        response.Headers.Location!.OriginalString.ShouldBe("/");
        (await MeAsync(browser)).GetProperty("state").GetString().ShouldBe("approved");
    }

    [Test]
    public async Task Invite_WhenRejectedPersonAccepts_ShouldApprove()
    {
        var email = await TestUsers.RejectedAsync("rejected-invitee-accepts@example.test");
        var link = await InviteAsync(email, "member");
        using var browser = Browser();

        using var response = await SignInWithInviteAsync(browser, "sub-rejected-invitee", email, InviteHelpers.TokenOf(link));

        response.Headers.Location!.OriginalString.ShouldBe("/");
        (await MeAsync(browser)).GetProperty("state").GetString().ShouldBe("approved");
    }

    [Test]
    public async Task Invite_WhenAcceptedWithAnotherEmail_ShouldRedirectWrongAccount()
    {
        var link = await InviteAsync("meant-for@example.test", "admin");
        var token = InviteHelpers.TokenOf(link);
        using var browser = Browser();

        using var response = await SignInWithInviteAsync(browser, "sub-wrong", "someone-else@example.test", token);

        response.Headers.Location!.OriginalString.ShouldBe($"/invite/{token}?error=wrong_account");
        await ShouldHaveNoSessionAsync(browser);
        (await InviteStatusAsync(link)).ShouldBe(HttpStatusCode.OK);
        var people = (await Client.GetFromJsonAsync<JsonNode>("/api/admin/people"))!["people"]!.AsArray();
        people.Select(p => p!["email"]!.GetValue<string>()).ShouldNotContain("someone-else@example.test");
    }

    [Test]
    public async Task Invite_WhenWrongAccountIsAnExistingRejectedPerson_ShouldChangeNothing()
    {
        var email = await TestUsers.RejectedAsync("still-rejected@example.test");
        var link = await InviteAsync("meant-for-rejected@example.test", "admin");
        using var browser = Browser();

        using var response = await SignInWithInviteAsync(browser, "sub-still-rejected", email, InviteHelpers.TokenOf(link));

        response.Headers.Location!.OriginalString.ShouldEndWith("?error=wrong_account");
        var people = (await Client.GetFromJsonAsync<JsonNode>("/api/admin/people"))!["people"]!.AsArray();
        people.Single(p => p!["email"]!.GetValue<string>() == email)!["status"]!.GetValue<string>().ShouldBe("disabled");
    }

    [Test]
    public async Task Invite_WhenUsedTwice_ShouldRedirectInviteUsed()
    {
        var link = await InviteAsync("twice@example.test", "member");
        var token = InviteHelpers.TokenOf(link);
        using var first = Browser();
        await SignInWithInviteAsync(first, "sub-twice", "twice@example.test", token);
        using var second = Browser();

        using var response = await SignInWithInviteAsync(second, "sub-twice", "twice@example.test", token);

        response.Headers.Location!.OriginalString.ShouldBe($"/invite/{token}?error=invite_used");
        await ShouldHaveNoSessionAsync(second);
    }

    [Test]
    public async Task Invite_WhenCancelled_ShouldRedirectNotFound()
    {
        var link = await InviteAsync("cancelled@example.test", "member");
        var token = InviteHelpers.TokenOf(link);
        await Client.DeleteAsync($"/api/admin/invites/{link["inviteId"]!.GetValue<string>()}");
        using var browser = Browser();

        using var response = await SignInWithInviteAsync(browser, "sub-cancelled", "cancelled@example.test", token);

        response.Headers.Location!.OriginalString.ShouldBe($"/invite/{token}?error=invite_not_found");
    }

    [TestCase("short")]
    [TestCase("not-a-valid-token-%3Cscript%3E")]
    public async Task Invite_WhenTokenMalformed_ShouldRedirectNotFoundWithoutEchoingIt(string rawToken)
    {
        using var browser = Browser();

        using var response = await SignInWithInviteAsync(browser, "sub-malformed", "malformed@example.test", rawToken);

        var location = response.Headers.Location!.OriginalString;
        location.ShouldBe("/invite/invalid?error=invite_not_found");
        location.ShouldNotContain("short");
        location.ShouldNotContain("script");
        await ShouldHaveNoSessionAsync(browser);
    }

    [Test]
    public async Task Invite_WhenWellFormedButUnknown_ShouldRedirectNotFound()
    {
        var token = new string('a', 43);
        using var browser = Browser();

        using var response = await SignInWithInviteAsync(browser, "sub-unknown", "unknown@example.test", token);

        response.Headers.Location!.OriginalString.ShouldBe($"/invite/{token}?error=invite_not_found");
    }

    private async Task<JsonNode> InviteAsync(string email, string role)
        => (await InviteHelpers.CreateInviteAsync(Client, [email], role))["links"]![0]!;

    private async Task<HttpStatusCode> InviteStatusAsync(JsonNode link)
    {
        using var response = await AnonymousClient.GetAsync($"/api/invites/{InviteHelpers.TokenOf(link)}");
        return response.StatusCode;
    }
}
