using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http.Connections;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Invites;
using ScribeWorks.WebApi.Tests.Live;

namespace ScribeWorks.WebApi.Tests.People;

// The invites and counts of the People view (C3), and the live update an open page gets when invites change.
[TestFixture]
public class PeopleInvitesTests : ApiTestFixture
{
    private const string PEOPLE = "/api/admin/people";

    [Test]
    public async Task People_InvitesListed_ShouldShowOnlyOpenInvites()
    {
        await InviteAsync("open@example.test", "member");
        var cancelled = await InviteAsync("cancelled@example.test", "member");
        var used = await InviteAsync("used@example.test", "member");
        var reissued = await InviteAsync("reissued@example.test", "member");
        (await Client.DeleteAsync($"/api/admin/invites/{Id(cancelled)}")).EnsureSuccessStatusCode();
        await InviteStates.MarkUsedAsync(Factory, used, await InviteStates.UserIdOfAsync(Client));
        (await Client.PostAsync($"/api/admin/invites/{Id(reissued)}/link", null)).EnsureSuccessStatusCode();

        var emails = (await InviteRowsAsync()).Select(r => r["email"]!.GetValue<string>()).ToList();

        emails.ShouldContain("open@example.test");
        emails.ShouldContain("reissued@example.test");
        emails.ShouldNotContain("cancelled@example.test");
        emails.ShouldNotContain("used@example.test");
        emails.Count(e => e == "reissued@example.test").ShouldBe(1);
    }

    [Test]
    public async Task People_InvitesListed_ShouldHaveTheRowShapeNewestFirstWithRoleAndExpiry()
    {
        await InviteAsync("shape-old@example.test", "member");
        Clock.Advance(TimeSpan.FromMinutes(5));
        await InviteAsync("shape-new@example.test", "admin");
        var body = (await Client.GetFromJsonAsync<JsonNode>(PEOPLE))!;

        ContractShape.AssertMatches(body, "identity/people.json");
        var rows = body["invites"]!.AsArray().Where(r => r!["email"]!.GetValue<string>().StartsWith("shape-", StringComparison.Ordinal)).ToList();
        rows.Select(r => r!["email"]!.GetValue<string>()).ShouldBe(["shape-new@example.test", "shape-old@example.test"]);
        rows[0]!["role"]!.GetValue<string>().ShouldBe("admin");
        rows[1]!["role"]!.GetValue<string>().ShouldBe("member");
        rows[0]!["expiresLabel"]!.GetValue<string>().ShouldBe(Clock.GetUtcNow().AddDays(7).ToString("d MMM", System.Globalization.CultureInfo.InvariantCulture));
        rows[0]!["id"]!.GetValue<string>().ShouldNotBeNullOrEmpty();
    }

    [Test]
    public async Task People_InvitesListed_ShouldDropAnInviteOnceItExpires()
    {
        await InviteAsync("expiring@example.test", "member");
        (await InviteRowsAsync()).Select(r => r["email"]!.GetValue<string>()).ShouldContain("expiring@example.test");

        Clock.Advance(TimeSpan.FromDays(7));

        (await InviteRowsAsync()).Select(r => r["email"]!.GetValue<string>()).ShouldNotContain("expiring@example.test");
    }

    [Test]
    public async Task People_Counts_ShouldCountPeopleWaitingOpenInvitesAndApprovedAdmins()
    {
        var before = await CountsAsync();
        await TestUsers.PendingAsync("count-pending@example.test");
        await TestUsers.ApprovedAsync("count-member@example.test");
        await TestUsers.RejectedAsync("count-disabled@example.test");
        await TestUsers.AdminAsync("count-admin@example.test");
        var disabledAdmin = await TestUsers.AdminAsync("count-disabled-admin@example.test");
        (await Client.PostAsync($"{PEOPLE}/{await IdOfAsync(disabledAdmin)}/reject", null)).EnsureSuccessStatusCode();
        await InviteAsync("count-invite-1@example.test", "member");
        var second = await InviteAsync("count-invite-2@example.test", "member");
        await InviteAsync("count-invite-3@example.test", "member");
        (await Client.DeleteAsync($"/api/admin/invites/{Id(second)}")).EnsureSuccessStatusCode();

        var after = await CountsAsync();

        // Five new people (disabled and disabled-admin count in "all"), one waiting, one admin, two open invites.
        (after.All - before.All).ShouldBe(5);
        (after.Waiting - before.Waiting).ShouldBe(1);
        (after.Admins - before.Admins).ShouldBe(1);
        (after.Invited - before.Invited).ShouldBe(2);
    }

    [Test]
    public async Task Invites_WhenCreatedReissuedOrCancelled_ShouldSendPeopleChangedToAdmins()
    {
        await using var admin = await HubReceiver.StartAsync(Factory, await TestUsers.AdminAsync(), HttpTransportType.WebSockets);

        var link = await InviteAsync("live-invite@example.test", "member");
        (await admin.NextAsync()).GetProperty("type").GetString().ShouldBe("peopleChanged");
        (await Client.PostAsync($"/api/admin/invites/{Id(link)}/link", null)).EnsureSuccessStatusCode();
        (await admin.NextAsync()).GetProperty("type").GetString().ShouldBe("peopleChanged");
        (await Client.DeleteAsync($"/api/admin/invites/{Id(link)}")).EnsureSuccessStatusCode();
        (await admin.NextAsync()).GetProperty("type").GetString().ShouldBe("peopleChanged");
    }

    private async Task<JsonNode> InviteAsync(string email, string role)
        => (await InviteHelpers.CreateInviteAsync(Client, [email], role))["links"]![0]!;

    private static string Id(JsonNode link) => link["inviteId"]?.GetValue<string>() ?? link["id"]!.GetValue<string>();

    private async Task<List<JsonNode>> InviteRowsAsync()
        => (await Client.GetFromJsonAsync<JsonNode>(PEOPLE))!["invites"]!.AsArray().Select(r => r!).ToList();

    private async Task<(int All, int Waiting, int Invited, int Admins)> CountsAsync()
    {
        var counts = (await Client.GetFromJsonAsync<JsonNode>(PEOPLE))!["counts"]!;
        return (counts["all"]!.GetValue<int>(), counts["waiting"]!.GetValue<int>(), counts["invited"]!.GetValue<int>(), counts["admins"]!.GetValue<int>());
    }

    private async Task<string> IdOfAsync(string email)
    {
        var body = (await Client.GetFromJsonAsync<JsonNode>(PEOPLE))!;
        return body["people"]!.AsArray().Single(r => r!["email"]!.GetValue<string>() == email)!["id"]!.GetValue<string>();
    }
}
