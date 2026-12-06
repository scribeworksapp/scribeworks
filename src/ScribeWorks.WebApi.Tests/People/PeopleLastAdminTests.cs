using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Accounts.Admin;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Tests.People;

// The last-admin guard. In this fixture the bootstrap admin is the only admin and no test makes another one, so every test
// starts from "one approved admin".
[TestFixture]
public class PeopleLastAdminTests : ApiTestFixture
{
    private const string PEOPLE = "/api/admin/people";

    [Test]
    public async Task Role_WhenDemotingLastAdmin_ShouldReturn409LastAdmin()
    {
        var id = await AdminIdAsync();

        var response = await Client.PutAsJsonAsync($"{PEOPLE}/{id}/role", new { role = "member" });

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("last_admin");
        (await Client.GetFromJsonAsync<JsonNode>(PEOPLE))!["counts"]!["admins"]!.GetValue<int>().ShouldBe(1);
    }

    [Test]
    public async Task Role_WhenMakingTheLastAdminAnAdmin_ShouldReturn204()
    {
        var id = await AdminIdAsync();

        (await Client.PutAsJsonAsync($"{PEOPLE}/{id}/role", new { role = "admin" })).StatusCode.ShouldBe(HttpStatusCode.NoContent);
    }

    [Test]
    public async Task Disable_WhenSelfAndLastAdmin_ShouldReturnCannotRejectYourselfFirst()
    {
        var id = await AdminIdAsync();

        var response = await Client.PostAsync($"{PEOPLE}/{id}/reject", null);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("cannot_reject_yourself");
    }

    // Over HTTP the caller is always an approved admin, so a caller other than the target means a second admin and the guard
    // can't trip on Disable. It is the contract's rule for the service itself, so it's checked there with a caller who isn't
    // an admin, built with a fixed ICurrentUser.
    [Test]
    public async Task Disable_WhenLastAdmin_ShouldReturn409LastAdmin()
    {
        var member = await TestUsers.ApprovedAsync("last-admin-caller@example.test");
        var memberId = Guid.Parse(await IdOfAsync(member));
        var adminId = Guid.Parse(await AdminIdAsync());
        using var scope = Factory.Services.CreateScope();
        var people = ActivatorUtilities.CreateInstance<PeopleAdmin>(scope.ServiceProvider, new FixedCurrentUser(memberId));

        var error = await Should.ThrowAsync<ConflictException>(() => people.RejectAsync(adminId));

        error.Message.ShouldBe("last_admin");
        (await Client.GetFromJsonAsync<JsonNode>(PEOPLE))!["counts"]!["admins"]!.GetValue<int>().ShouldBe(1);
    }

    private async Task<string> AdminIdAsync() => await IdOfAsync(ADMIN_EMAIL);

    private async Task<string> IdOfAsync(string email)
    {
        var body = (await Client.GetFromJsonAsync<JsonNode>(PEOPLE))!;
        return body["people"]!.AsArray().Single(r => r!["email"]!.GetValue<string>() == email)!["id"]!.GetValue<string>();
    }

    private sealed class FixedCurrentUser(Guid id) : ICurrentUser
    {
        public Guid? Id => id;
    }
}
