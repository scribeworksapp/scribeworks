using System.Globalization;
using ScribeWorks.WebApi.Features.Accounts.Invites;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Identity.Google;

namespace ScribeWorks.WebApi.Tests.Invites;

// GET /api/invites/{token} (C2) against the real invite service.
[TestFixture]
public class InviteLookupTests : GoogleSignInFixture
{
    [Test]
    public async Task Lookup_ShouldReturnEmailRoleAndInviter()
    {
        var link = (await InviteHelpers.CreateInviteAsync(Client, ["lookup@example.test"], "admin"))["links"]![0]!;

        var body = await AnonymousClient.GetFromJsonAsync<JsonNode>($"/api/invites/{InviteHelpers.TokenOf(link)}");

        body!["email"]!.GetValue<string>().ShouldBe("lookup@example.test");
        body["role"]!.GetValue<string>().ShouldBe("admin");
        body["invitedByName"]!.GetValue<string>().ShouldBe("admin");
        body["expiresLabel"]!.GetValue<string>().ShouldBe(Clock.GetUtcNow().AddDays(7).UtcDateTime.ToString(InviteService.EXPIRES_FORMAT, CultureInfo.InvariantCulture));
    }

    [Test]
    public async Task Lookup_WhenInvitedByAnotherAdmin_ShouldNameThatAdmin()
    {
        using var second = ClientFor(await TestUsers.AdminAsync("second-admin@example.test"));
        var link = (await InviteHelpers.CreateInviteAsync(second, ["lookup-second@example.test"], "member"))["links"]![0]!;

        var body = await AnonymousClient.GetFromJsonAsync<JsonNode>($"/api/invites/{InviteHelpers.TokenOf(link)}");

        body!["invitedByName"]!.GetValue<string>().ShouldBe("second-admin");
    }

    [Test]
    public async Task Lookup_WhenCancelled_ShouldReturn404()
    {
        var link = (await InviteHelpers.CreateInviteAsync(Client, ["lookup-cancelled@example.test"], "member"))["links"]![0]!;
        await Client.DeleteAsync($"/api/admin/invites/{link["inviteId"]!.GetValue<string>()}");

        (await ErrorOfAsync(InviteHelpers.TokenOf(link))).ShouldBe((HttpStatusCode.NotFound, "invite_not_found"));
    }

    [Test]
    public async Task Lookup_WhenUsed_ShouldReturn410InviteUsed()
    {
        var link = (await InviteHelpers.CreateInviteAsync(Client, ["lookup-used@example.test"], "member"))["links"]![0]!;
        await AcceptInviteAsync(link);

        (await ErrorOfAsync(InviteHelpers.TokenOf(link))).ShouldBe((HttpStatusCode.Gone, "invite_used"));
    }

    [Test]
    public async Task Lookup_WhenUnknownOrMalformedToken_ShouldReturn404()
    {
        (await ErrorOfAsync(new string('a', 43))).ShouldBe((HttpStatusCode.NotFound, "invite_not_found"));
        (await ErrorOfAsync("short")).ShouldBe((HttpStatusCode.NotFound, "invite_not_found"));
        (await ErrorOfAsync(new string('a', 42) + "!")).ShouldBe((HttpStatusCode.NotFound, "invite_not_found"));
    }

    private async Task<(HttpStatusCode Status, string? Error)> ErrorOfAsync(string token)
    {
        using var response = await AnonymousClient.GetAsync($"/api/invites/{token}");
        var body = await response.Content.ReadFromJsonAsync<JsonNode>();
        return (response.StatusCode, body?["error"]?.GetValue<string>());
    }
}
