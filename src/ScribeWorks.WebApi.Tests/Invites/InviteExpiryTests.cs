using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Accounts.Invites;
using ScribeWorks.WebApi.Tests.Auth;

namespace ScribeWorks.WebApi.Tests.Invites;

// Invites that run past their 7 days. Advancing the fixture's clock is shared by every test in it, so these live apart from
// the fixtures that assert on the expiry label.
[TestFixture]
public class InviteExpiryTests : ApiTestFixture
{
    [Test]
    public async Task Lookup_WhenExpired_ShouldReturn410InviteExpired()
    {
        var link = (await InviteHelpers.CreateInviteAsync(Client, ["lookup-expired@example.test"], "member"))["links"]![0]!;
        Clock.Advance(TimeSpan.FromDays(7));

        (await ErrorOfAsync(InviteHelpers.TokenOf(link))).ShouldBe((HttpStatusCode.Gone, "invite_expired"));
    }

    [Test]
    public async Task Reissue_WhenExpired_ShouldGiveAWorkingLinkWithAFreshExpiry()
    {
        var link = (await InviteHelpers.CreateInviteAsync(Client, ["reissue-expired@example.test"], "member"))["links"]![0]!;
        Clock.Advance(TimeSpan.FromDays(8));

        using var response = await Client.PostAsync($"/api/admin/invites/{link["inviteId"]!.GetValue<string>()}/link", null);

        var reissued = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        var expected = Clock.GetUtcNow().AddDays(7).UtcDateTime.ToString(InviteService.EXPIRES_FORMAT, CultureInfo.InvariantCulture);
        reissued["expiresLabel"]!.GetValue<string>().ShouldBe(expected);
        (await AnonymousClient.GetAsync($"/api/invites/{InviteHelpers.TokenOf(reissued)}")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Create_WhenEarlierInviteExpired_ShouldLeaveItExpiredNotCancelled()
    {
        var old = (await InviteHelpers.CreateInviteAsync(Client, ["expired-then-new@example.test"], "member"))["links"]![0]!;
        Clock.Advance(TimeSpan.FromDays(8));

        await InviteHelpers.CreateInviteAsync(Client, ["expired-then-new@example.test"], "member");

        using var response = await AnonymousClient.GetAsync($"/api/invites/{InviteHelpers.TokenOf(old)}");
        response.StatusCode.ShouldBe(HttpStatusCode.Gone);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("invite_expired");
    }

    private async Task<(HttpStatusCode Status, string? Error)> ErrorOfAsync(string token)
    {
        using var response = await AnonymousClient.GetAsync($"/api/invites/{token}");
        var body = await response.Content.ReadFromJsonAsync<JsonNode>();
        return (response.StatusCode, body?["error"]?.GetValue<string>());
    }
}
