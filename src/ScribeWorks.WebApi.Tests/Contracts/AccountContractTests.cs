using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Accounts.Invites;
using ScribeWorks.WebApi.Tests.Auth;

namespace ScribeWorks.WebApi.Tests.Contracts;

// C1–C3 against their goldens, written as flows (create, then look up, re-issue and cancel with what came back) so they pass
// unchanged against the stand-in invite service and the real one.
[TestFixture]
public class AccountContractTests : ApiTestFixture
{
    [Test]
    public async Task AccountContracts_AuthOptions_ShouldMatch()
    {
        var body = JsonNode.Parse(await AnonymousClient.GetStringAsync("/api/auth/options"));

        ContractShape.AssertMatches(body, "identity/auth-options.json");
        body.ShouldNotBeNull();
    }

    [Test]
    public async Task AccountContracts_People_ShouldMatch()
    {
        await TestUsers.PendingAsync("contract-waiting@example.test");
        await CreateInviteAsync("contract-people-invitee@example.test");

        var body = await Client.GetFromJsonAsync<JsonNode>("/api/admin/people");

        ContractShape.AssertMatches(body, "identity/people.json");
        body.ShouldNotBeNull();
    }

    [Test]
    public async Task AccountContracts_InvitesCreated_ShouldMatch()
    {
        var body = await InviteHelpers.CreateInviteAsync(Client, ["contract-created@example.test", "not-an-email"], "member");

        ContractShape.AssertMatches(body, "admin/invites-created.json");
        body["links"]!.AsArray().Count.ShouldBe(1);
        body["skipped"]!.AsArray().Single()!["reason"]!.GetValue<string>().ShouldBe("invalid_email");
    }

    [Test]
    public async Task AccountContracts_InviteLink_ShouldMatch()
    {
        var link = await CreateInviteAsync("contract-link@example.test");
        var oldToken = InviteHelpers.TokenOf(link);

        using var response = await Client.PostAsync($"/api/admin/invites/{link["inviteId"]!.GetValue<string>()}/link", null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var reissued = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        ContractShape.AssertMatches(reissued, "admin/invite-link.json");
        reissued["inviteId"]!.GetValue<string>().ShouldBe(link["inviteId"]!.GetValue<string>());
        InviteHelpers.TokenOf(reissued).ShouldNotBe(oldToken);
        (await AnonymousClient.GetAsync($"/api/invites/{oldToken}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await AnonymousClient.GetAsync($"/api/invites/{InviteHelpers.TokenOf(reissued)}")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task AccountContracts_Invite_ShouldMatch()
    {
        var link = await CreateInviteAsync("contract-invite@example.test");

        using var response = await AnonymousClient.GetAsync($"/api/invites/{InviteHelpers.TokenOf(link)}");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        ContractShape.AssertMatches(body, "invites/invite.json");
        body["email"]!.GetValue<string>().ShouldBe("contract-invite@example.test");
        body["role"]!.GetValue<string>().ShouldBe("member");
    }

    [Test]
    public async Task Invite_WhenNoPublicUrl_ShouldUseTheRequestOriginInTheLink()
    {
        var link = await CreateInviteAsync("contract-origin@example.test");

        link["url"]!.GetValue<string>().ShouldStartWith($"{Client.BaseAddress!.GetLeftPart(UriPartial.Authority)}/invite/");
    }

    [Test]
    public async Task Invite_WhenAdminRole_ShouldLookUpAsAdmin()
    {
        var body = await InviteHelpers.CreateInviteAsync(Client, ["contract-admin-role@example.test"], "admin");

        var lookup = await AnonymousClient.GetFromJsonAsync<JsonNode>($"/api/invites/{InviteHelpers.TokenOf(body["links"]![0]!)}");

        lookup!["role"]!.GetValue<string>().ShouldBe("admin");
    }

    [Test]
    public async Task Invites_WhenBlankOrNullEmail_ShouldSkipAsInvalid()
    {
        using var response = await Client.PostAsJsonAsync("/api/admin/invites", new { emails = new string?[] { null, "  " }, role = "member" });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        body["links"]!.AsArray().ShouldBeEmpty();
        body["skipped"]!.AsArray().Select(s => s!["reason"]!.GetValue<string>()).ShouldBe(["invalid_email", "invalid_email"]);
    }

    [Test]
    public void AccountContracts_InviteRoleRequest_ShouldRoundTrip()
    {
        ContractErrors.RoundTrip<InviteRoleRequest>("admin/invite-role-request.json").Role.ShouldBe("member");
    }

    [Test]
    public async Task Invite_WhenCancelled_ShouldBeNotFoundEverywhere()
    {
        var link = await CreateInviteAsync("contract-cancel@example.test");
        var id = link["inviteId"]!.GetValue<string>();

        (await Client.DeleteAsync($"/api/admin/invites/{id}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await AnonymousClient.GetAsync($"/api/invites/{InviteHelpers.TokenOf(link)}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Client.DeleteAsync($"/api/admin/invites/{id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Client.PostAsync($"/api/admin/invites/{id}/link", null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Invite_WhenUnknown_ShouldReturn404()
    {
        var token = new string('a', 43);

        var lookup = await AnonymousClient.GetAsync($"/api/invites/{token}");
        lookup.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await lookup.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("invite_not_found");
        (await Client.DeleteAsync($"/api/admin/invites/{Guid.NewGuid()}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Client.PostAsync($"/api/admin/invites/{Guid.NewGuid()}/link", null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Invite_WhenExpired_ShouldReturn410()
    {
        var link = await CreateInviteAsync("contract-expired@example.test");
        Clock.Advance(TimeSpan.FromDays(8));

        var response = await AnonymousClient.GetAsync($"/api/invites/{InviteHelpers.TokenOf(link)}");

        response.StatusCode.ShouldBe(HttpStatusCode.Gone);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("invite_expired");
    }

    [Test]
    public async Task Invites_WhenNoEmailsOrTooMany_ShouldReturn400()
    {
        var none = await Client.PostAsJsonAsync("/api/admin/invites", new { emails = Array.Empty<string>(), role = "member" });
        none.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await none.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("no_emails");

        var many = await Client.PostAsJsonAsync(
            "/api/admin/invites",
            new { emails = Enumerable.Range(0, 51).Select(i => $"many{i}@example.test").ToArray(), role = "member" });
        many.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await many.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("too_many_emails");
    }

    [Test]
    public async Task Invites_WhenNotAdmin_ShouldReturn403()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("member-invites@example.test"));

        var response = await member.PostAsJsonAsync("/api/admin/invites", new { emails = new[] { "x@example.test" }, role = "member" });

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    private async Task<JsonNode> CreateInviteAsync(string email)
        => (await InviteHelpers.CreateInviteAsync(Client, [email], "member"))["links"]!.AsArray().Single()!;
}
