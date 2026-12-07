using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Identity.Google;

namespace ScribeWorks.WebApi.Tests.Invites;

// C2's admin side against the real invite service: create, re-issue, cancel.
[TestFixture]
public class InviteAdminTests : GoogleSignInFixture
{
    [Test]
    public async Task Create_WhenTwoEmails_ShouldReturnTwoLinks()
    {
        var body = await InviteHelpers.CreateInviteAsync(Client, ["mia.chen@acme.example", "raj@acme.example"], "member");

        var links = body["links"]!.AsArray();
        links.Count.ShouldBe(2);
        links.Select(l => l!["email"]!.GetValue<string>()).ShouldBe(["mia.chen@acme.example", "raj@acme.example"]);
        InviteHelpers.TokenOf(links[0]!).ShouldNotBe(InviteHelpers.TokenOf(links[1]!));
        links[0]!["expiresLabel"]!.GetValue<string>().ShouldBe(Clock.GetUtcNow().AddDays(7).UtcDateTime.ToString("d MMM", CultureInfo.InvariantCulture));
        body["skipped"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task Create_ShouldNormaliseTheEmailAndMakeA43CharacterToken()
    {
        var body = await InviteHelpers.CreateInviteAsync(Client, ["  Mixed.Case@Acme.Example "], "member");

        var link = body["links"]![0]!;
        link["email"]!.GetValue<string>().ShouldBe("mixed.case@acme.example");
        InviteHelpers.TokenOf(link).ShouldMatch("^[A-Za-z0-9_-]{43}$");
    }

    [Test]
    public async Task Create_WhenApprovedMember_ShouldSkipAlreadyMember()
    {
        var existing = await TestUsers.ApprovedAsync("already@example.test");

        var body = await InviteHelpers.CreateInviteAsync(Client, [existing.ToUpperInvariant(), "fresh@example.test"], "member");

        body["links"]!.AsArray().Select(l => l!["email"]!.GetValue<string>()).ShouldBe(["fresh@example.test"]);
        var skipped = body["skipped"]!.AsArray().Single()!;
        skipped["reason"]!.GetValue<string>().ShouldBe("already_member");
        skipped["email"]!.GetValue<string>().ShouldBe(existing);
    }

    [Test]
    public async Task Create_WhenPendingPerson_ShouldInviteThem()
    {
        var pending = await TestUsers.PendingAsync("waiting-invitee@example.test");

        var body = await InviteHelpers.CreateInviteAsync(Client, [pending], "member");

        body["links"]!.AsArray().Count.ShouldBe(1);
        body["skipped"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task Create_WhenNoEmails_ShouldReturn400()
    {
        using var response = await Client.PostAsJsonAsync("/api/admin/invites", new { emails = Array.Empty<string>(), role = "member" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("no_emails");
    }

    [Test]
    public async Task Create_WhenOver50_ShouldReturn400TooMany()
    {
        var emails = Enumerable.Range(0, 51).Select(i => $"over{i}@example.test").ToArray();

        using var response = await Client.PostAsJsonAsync("/api/admin/invites", new { emails, role = "member" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("too_many_emails");
    }

    [Test]
    public async Task Create_WhenBadRole_ShouldReturn400()
    {
        using var response = await Client.PostAsJsonAsync("/api/admin/invites", new { emails = new[] { "r@example.test" }, role = "owner" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("bad_role");
    }

    [Test]
    public async Task Create_WhenInvalidEmail_ShouldSkip()
    {
        var body = await InviteHelpers.CreateInviteAsync(Client, ["not-an-email", "a@b@c.example", "ok@example.test"], "member");

        body["links"]!.AsArray().Count.ShouldBe(1);
        body["skipped"]!.AsArray().Select(s => s!["reason"]!.GetValue<string>()).ShouldBe(["invalid_email", "invalid_email"]);
    }

    [Test]
    public async Task Create_WhenSecondInviteForSameEmail_ShouldReplaceFirst()
    {
        var first = (await InviteHelpers.CreateInviteAsync(Client, ["twice@example.test"], "member"))["links"]![0]!;
        var second = (await InviteHelpers.CreateInviteAsync(Client, ["Twice@example.test"], "admin"))["links"]![0]!;

        (await AnonymousClient.GetAsync($"/api/invites/{InviteHelpers.TokenOf(first)}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        var lookup = await AnonymousClient.GetFromJsonAsync<JsonNode>($"/api/invites/{InviteHelpers.TokenOf(second)}");
        lookup!["role"]!.GetValue<string>().ShouldBe("admin");
        (await Client.PostAsync($"/api/admin/invites/{first["inviteId"]!.GetValue<string>()}/link", null)).StatusCode
            .ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Create_WhenNotAdmin_ShouldReturn403()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("member-not-admin@example.test"));

        using var response = await member.PostAsJsonAsync("/api/admin/invites", new { emails = new[] { "x@example.test" }, role = "member" });

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Reissue_ShouldVoidOldToken()
    {
        var link = (await InviteHelpers.CreateInviteAsync(Client, ["reissue@example.test"], "member"))["links"]![0]!;
        var id = link["inviteId"]!.GetValue<string>();

        using var response = await Client.PostAsync($"/api/admin/invites/{id}/link", null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var reissued = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        reissued["inviteId"]!.GetValue<string>().ShouldBe(id);
        (await AnonymousClient.GetAsync($"/api/invites/{InviteHelpers.TokenOf(link)}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await AnonymousClient.GetAsync($"/api/invites/{InviteHelpers.TokenOf(reissued)}")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Reissue_WhenUsedOrCancelled_ShouldReturn404()
    {
        var cancelled = (await InviteHelpers.CreateInviteAsync(Client, ["reissue-cancelled@example.test"], "member"))["links"]![0]!;
        var used = (await InviteHelpers.CreateInviteAsync(Client, ["reissue-used@example.test"], "member"))["links"]![0]!;
        await Client.DeleteAsync($"/api/admin/invites/{cancelled["inviteId"]!.GetValue<string>()}");
        await AcceptInviteAsync(used);

        (await Client.PostAsync($"/api/admin/invites/{cancelled["inviteId"]!.GetValue<string>()}/link", null)).StatusCode
            .ShouldBe(HttpStatusCode.NotFound);
        (await Client.PostAsync($"/api/admin/invites/{used["inviteId"]!.GetValue<string>()}/link", null)).StatusCode
            .ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Cancel_ShouldReturn204()
    {
        var link = (await InviteHelpers.CreateInviteAsync(Client, ["cancel@example.test"], "member"))["links"]![0]!;

        using var response = await Client.DeleteAsync($"/api/admin/invites/{link["inviteId"]!.GetValue<string>()}");

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await AnonymousClient.GetAsync($"/api/invites/{InviteHelpers.TokenOf(link)}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Create_WhenRejectedPerson_ShouldInviteThem()
    {
        var rejected = await TestUsers.RejectedAsync("rejected-invitee@example.test");

        var body = await InviteHelpers.CreateInviteAsync(Client, [rejected], "member");

        body["links"]!.AsArray().Count.ShouldBe(1);
        body["skipped"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task Cancel_WhenUnknownOrUsed_ShouldReturn404()
    {
        var used = (await InviteHelpers.CreateInviteAsync(Client, ["cancel-used@example.test"], "member"))["links"]![0]!;
        await AcceptInviteAsync(used);

        (await Client.DeleteAsync($"/api/admin/invites/{Guid.NewGuid()}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Client.DeleteAsync($"/api/admin/invites/{used["inviteId"]!.GetValue<string>()}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task SetRole_WhenAdminChangesAPendingInvite_ShouldReturn204AndChangeWhatTheInviteGives()
    {
        var link = (await InviteHelpers.CreateInviteAsync(Client, ["role-change@example.test"], "member"))["links"]![0]!;

        using var response = await Client.PutAsJsonAsync($"/api/admin/invites/{link["inviteId"]!.GetValue<string>()}/role", new { role = "admin" });

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var lookup = await AnonymousClient.GetFromJsonAsync<JsonNode>($"/api/invites/{InviteHelpers.TokenOf(link)}");
        lookup!["role"]!.GetValue<string>().ShouldBe("admin");
        var listed = (await Client.GetFromJsonAsync<JsonNode>("/api/admin/people"))!["invites"]!.AsArray();
        listed.Single(i => i!["email"]!.GetValue<string>() == "role-change@example.test")!["role"]!.GetValue<string>().ShouldBe("admin");
    }

    [Test]
    public async Task SetRole_WhenNotAdmin_ShouldReturn403()
    {
        var link = (await InviteHelpers.CreateInviteAsync(Client, ["role-403@example.test"], "member"))["links"]![0]!;
        using var member = ClientFor(await TestUsers.ApprovedAsync("member-role@example.test"));

        using var response = await member.PutAsJsonAsync($"/api/admin/invites/{link["inviteId"]!.GetValue<string>()}/role", new { role = "admin" });

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task SetRole_WhenUnknownCancelledOrUsed_ShouldReturn404()
    {
        var cancelled = (await InviteHelpers.CreateInviteAsync(Client, ["role-cancelled@example.test"], "member"))["links"]![0]!;
        var cancelledId = cancelled["inviteId"]!.GetValue<string>();
        (await Client.DeleteAsync($"/api/admin/invites/{cancelledId}")).EnsureSuccessStatusCode();
        var used = (await InviteHelpers.CreateInviteAsync(Client, ["role-used@example.test"], "member"))["links"]![0]!;
        await AcceptInviteAsync(used);

        (await Client.PutAsJsonAsync($"/api/admin/invites/{Guid.NewGuid()}/role", new { role = "admin" })).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Client.PutAsJsonAsync($"/api/admin/invites/{cancelledId}/role", new { role = "admin" })).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Client.PutAsJsonAsync($"/api/admin/invites/{used["inviteId"]!.GetValue<string>()}/role", new { role = "admin" })).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task SetRole_WhenRoleIsNotMemberOrAdmin_ShouldReturn400()
    {
        var link = (await InviteHelpers.CreateInviteAsync(Client, ["role-bad@example.test"], "member"))["links"]![0]!;

        using var response = await Client.PutAsJsonAsync($"/api/admin/invites/{link["inviteId"]!.GetValue<string>()}/role", new { role = "owner" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("bad_role");
    }
}
