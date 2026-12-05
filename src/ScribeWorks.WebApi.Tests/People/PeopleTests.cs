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
        var states = body["rows"]!.AsArray().Select(r => r!["state"]!.GetValue<string>()).ToList();
        states.ShouldBe(states.OrderBy(s => Array.IndexOf(["pending", "approved", "rejected"], s)).ToList());
        states.ShouldContain("pending");
        states.ShouldContain("rejected");
        var pending = body["rows"]!.AsArray().Single(r => r!["email"]!.GetValue<string>() == "listed-pending@example.test")!;
        pending["joinedLabel"]!.GetValue<string>().ShouldBe("2 Jan 2026");
        pending["isAdmin"]!.GetValue<bool>().ShouldBeFalse();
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
        (await StateOfAsync("to-approve-people@example.test")).ShouldBe("approved");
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
        (await StateOfAsync("to-reject-people@example.test")).ShouldBe("rejected");
    }

    [Test]
    public async Task Reject_WhenSelf_ShouldReturn409()
    {
        var id = await IdOfAsync(ADMIN_EMAIL);

        var response = await Client.PostAsync($"{PEOPLE}/{id}/reject", null);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await StateOfAsync(ADMIN_EMAIL)).ShouldBe("approved");
    }

    private async Task<string> IdOfAsync(string email) => (await RowOfAsync(email))["id"]!.GetValue<string>();

    private async Task<string> StateOfAsync(string email) => (await RowOfAsync(email))["state"]!.GetValue<string>();

    private async Task<JsonNode> RowOfAsync(string email)
    {
        var body = (await Client.GetFromJsonAsync<JsonNode>(PEOPLE))!;
        return body["rows"]!.AsArray().Single(r => r!["email"]!.GetValue<string>() == email)!;
    }
}
