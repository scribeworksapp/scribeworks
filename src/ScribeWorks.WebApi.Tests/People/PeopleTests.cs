using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.People;

// People admin (C5) through its HTTP routes, as the bootstrap admin unless a test says otherwise.
[TestFixture]
public class PeopleTests : ApiTestFixture
{
    private const string PEOPLE = "/api/admin/people";

    [Test]
    public async Task People_WhenAdmin_ShouldListPendingFirst()
    {
        await TestUsers.ApprovedAsync("listed-approved@example.test");
        await TestUsers.PendingAsync("listed-pending@example.test");
        await TestUsers.RejectedAsync("listed-rejected@example.test");

        var body = (await Client.GetFromJsonAsync<JsonNode>(PEOPLE))!;

        ContractShape.AssertMatches(body, "identity/people.json");
        var statuses = body["people"]!.AsArray().Select(r => r!["status"]!.GetValue<string>()).ToList();
        statuses.ShouldBe(statuses.OrderBy(s => Array.IndexOf(["waiting", "active", "disabled"], s)).ToList());
        statuses.ShouldContain("waiting");
        statuses.ShouldContain("disabled");
        var pending = body["people"]!.AsArray().Single(r => r!["email"]!.GetValue<string>() == "listed-pending@example.test")!;
        pending["joinedLabel"]!.GetValue<string>().ShouldBe("2 Jan 2026");
        pending["role"]!.GetValue<string>().ShouldBe("member");
    }

    [Test]
    public async Task People_WhenNotAdmin_ShouldReturn403()
    {
        using var approved = ClientFor(await TestUsers.ApprovedAsync("not-admin-people@example.test"));
        using var pending = ClientFor(await TestUsers.PendingAsync("pending-people@example.test"));
        var id = await IdOfAsync("not-admin-people@example.test");

        var forbidden = await approved.GetAsync(PEOPLE);
        forbidden.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await forbidden.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("admins_only");
        (await approved.PostAsync($"{PEOPLE}/{id}/approve", null)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await approved.PostAsync($"{PEOPLE}/{id}/reject", null)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        var pendingResponse = await pending.GetAsync(PEOPLE);
        pendingResponse.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await pendingResponse.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("pending_approval");
    }

    [Test]
    public async Task Approve_WhenPending_ShouldMakeApproved()
    {
        await TestUsers.PendingAsync("to-approve-people@example.test");
        var id = await IdOfAsync("to-approve-people@example.test");

        var response = await Client.PostAsync($"{PEOPLE}/{id}/approve", null);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await StatusOfAsync("to-approve-people@example.test")).ShouldBe("active");
    }

    [Test]
    public async Task Approve_WhenUnknown_ShouldReturn404()
    {
        var response = await Client.PostAsync($"{PEOPLE}/{Guid.NewGuid()}/approve", null);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Reject_WhenPending_ShouldMakeRejected()
    {
        await TestUsers.PendingAsync("to-reject-people@example.test");
        var id = await IdOfAsync("to-reject-people@example.test");

        var response = await Client.PostAsync($"{PEOPLE}/{id}/reject", null);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await StatusOfAsync("to-reject-people@example.test")).ShouldBe("disabled");
    }

    [Test]
    public async Task Reject_WhenSelf_ShouldReturn409()
    {
        var id = await IdOfAsync(ADMIN_EMAIL);

        var response = await Client.PostAsync($"{PEOPLE}/{id}/reject", null);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await StatusOfAsync(ADMIN_EMAIL)).ShouldBe("active");
    }

    [Test]
    public async Task Role_WhenAdminMakesMemberAdmin_ShouldReturn204AndListAsAdmin()
    {
        await TestUsers.ApprovedAsync("to-promote-people@example.test");
        var id = await IdOfAsync("to-promote-people@example.test");

        var response = await Client.PutAsJsonAsync($"{PEOPLE}/{id}/role", new { role = "admin" });

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await RowOfAsync("to-promote-people@example.test"))["role"]!.GetValue<string>().ShouldBe("admin");
    }

    [Test]
    public async Task Role_WhenBadRole_ShouldReturn400()
    {
        var id = await IdOfAsync(ADMIN_EMAIL);

        var response = await Client.PutAsJsonAsync($"{PEOPLE}/{id}/role", new { role = "owner" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("bad_role");
    }

    [Test]
    public async Task Role_WhenUnknownId_ShouldReturn404()
    {
        var response = await Client.PutAsJsonAsync($"{PEOPLE}/{Guid.NewGuid()}/role", new { role = "member" });

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Role_WhenNotAdmin_ShouldReturn403()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("member-role@example.test"));
        var id = await IdOfAsync(ADMIN_EMAIL);

        var response = await member.PutAsJsonAsync($"{PEOPLE}/{id}/role", new { role = "member" });

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task People_ShouldMarkTheCallerIsYou()
    {
        await TestUsers.ApprovedAsync("someone-else-people@example.test");

        var body = (await Client.GetFromJsonAsync<JsonNode>(PEOPLE))!;

        var mine = body["people"]!.AsArray().Where(r => r!["isYou"]!.GetValue<bool>()).ToList();
        mine.Count.ShouldBe(1);
        mine[0]!["email"]!.GetValue<string>().ShouldBe(ADMIN_EMAIL);
    }

    private async Task<string> IdOfAsync(string email) => (await RowOfAsync(email))["id"]!.GetValue<string>();

    private async Task<string> StatusOfAsync(string email) => (await RowOfAsync(email))["status"]!.GetValue<string>();

    private async Task<JsonNode> RowOfAsync(string email)
    {
        var body = (await Client.GetFromJsonAsync<JsonNode>(PEOPLE))!;
        return body["people"]!.AsArray().Single(r => r!["email"]!.GetValue<string>() == email)!;
    }
}
