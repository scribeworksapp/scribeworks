using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.People;

// People admin (C3) beyond SCR-2: recordings counts, status words and order, roles, and disabling and enabling.
[TestFixture]
public class PeopleRolesTests : RecordingsFixture
{
    private const string PEOPLE = "/api/admin/people";

    [Test]
    public async Task People_ShouldCountOwnNonDeletedRecordings()
    {
        using var counted = ClientFor(await TestUsers.ApprovedAsync("counted@example.test"));
        using var other = ClientFor(await TestUsers.ApprovedAsync("counted-other@example.test"));
        await CreateAsync(counted, NewRequest("counted-1"));
        await CreateAsync(counted, NewRequest("counted-2"));
        var deleted = await CreateAsync(counted, NewRequest("counted-3"));
        await CreateAsync(other, NewRequest("counted-other-1"));
        (await counted.DeleteAsync($"/api/recordings/{deleted}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await RowOfAsync("counted@example.test"))["recordings"]!.GetValue<int>().ShouldBe(2);
        (await RowOfAsync("counted-other@example.test"))["recordings"]!.GetValue<int>().ShouldBe(1);
        (await RowOfAsync("admin@example.test"))["recordings"]!.GetValue<int>().ShouldBe(0);
    }

    [Test]
    public async Task People_ShouldShowStatusWordsAndOrderWaitingFirst()
    {
        await TestUsers.RejectedAsync("order-disabled-old@example.test");
        Clock.Advance(TimeSpan.FromMinutes(1));
        await TestUsers.ApprovedAsync("order-active-new@example.test");
        Clock.Advance(TimeSpan.FromMinutes(1));
        await TestUsers.PendingAsync("order-waiting-old@example.test");
        Clock.Advance(TimeSpan.FromMinutes(1));
        await TestUsers.RejectedAsync("order-disabled-new@example.test");
        Clock.Advance(TimeSpan.FromMinutes(1));
        await TestUsers.PendingAsync("order-waiting-new@example.test");

        var rows = (await Client.GetFromJsonAsync<JsonNode>(PEOPLE))!["people"]!.AsArray()
            .Where(r => r!["email"]!.GetValue<string>().StartsWith("order-", StringComparison.Ordinal))
            .Select(r => (Email: r!["email"]!.GetValue<string>(), Status: r["status"]!.GetValue<string>()))
            .ToList();

        rows.ShouldBe(
        [
            ("order-waiting-new@example.test", "waiting"),
            ("order-waiting-old@example.test", "waiting"),
            ("order-active-new@example.test", "active"),
            ("order-disabled-new@example.test", "disabled"),
            ("order-disabled-old@example.test", "disabled"),
        ]);
    }

    [Test]
    public async Task Role_WhenDemotingAnAdminWhileAnotherRemains_ShouldReturn204AndListAsMember()
    {
        await TestUsers.AdminAsync("demote-me@example.test");
        var id = await IdOfAsync("demote-me@example.test");

        var response = await Client.PutAsJsonAsync($"{PEOPLE}/{id}/role", new { role = "member" });

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await RowOfAsync("demote-me@example.test"))["role"]!.GetValue<string>().ShouldBe("member");
    }

    [Test]
    public async Task Disable_WhenActiveMember_ShouldListDisabledAndRefuseTheirRequests()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("to-disable@example.test"));
        (await member.GetAsync("/api/recordings")).StatusCode.ShouldBe(HttpStatusCode.OK);
        var id = await IdOfAsync("to-disable@example.test");

        var response = await Client.PostAsync($"{PEOPLE}/{id}/reject", null);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await RowOfAsync("to-disable@example.test"))["status"]!.GetValue<string>().ShouldBe("disabled");
        var refused = await member.GetAsync("/api/recordings");
        refused.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await refused.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("rejected");
    }

    [Test]
    public async Task Disable_WhenAnotherAdmin_ShouldListDisabledAsMember()
    {
        await TestUsers.AdminAsync("disable-admin@example.test");
        var id = await IdOfAsync("disable-admin@example.test");

        (await Client.PostAsync($"{PEOPLE}/{id}/reject", null)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var row = await RowOfAsync("disable-admin@example.test");
        row["status"]!.GetValue<string>().ShouldBe("disabled");
        row["role"]!.GetValue<string>().ShouldBe("member");
    }

    [Test]
    public async Task Enable_ShouldMakeThemActive()
    {
        using var member = ClientFor(await TestUsers.RejectedAsync("to-enable@example.test"));
        (await member.GetAsync("/api/recordings")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        var id = await IdOfAsync("to-enable@example.test");

        var response = await Client.PostAsync($"{PEOPLE}/{id}/approve", null);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await RowOfAsync("to-enable@example.test"))["status"]!.GetValue<string>().ShouldBe("active");
        (await member.GetAsync("/api/recordings")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    private async Task<string> IdOfAsync(string email) => (await RowOfAsync(email))["id"]!.GetValue<string>();

    private async Task<JsonNode> RowOfAsync(string email)
    {
        var body = (await Client.GetFromJsonAsync<JsonNode>(PEOPLE))!;
        return body["people"]!.AsArray().Single(r => r!["email"]!.GetValue<string>() == email)!;
    }
}
