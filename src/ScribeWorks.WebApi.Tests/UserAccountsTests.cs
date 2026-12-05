using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Tests.Dtos;

namespace ScribeWorks.WebApi.Tests;

// IUserAccounts through the probe routes that call it as an admin.
[TestFixture]
public class UserAccountsTests : ApiTestFixture
{
    [Test]
    public async Task Approve_WhenPending_ShouldBeApproved()
    {
        var email = await TestUsers.PendingAsync("to-approve@example.test");
        using var person = ClientFor(email);
        var id = await IdOfAsync(person);

        var response = await Client.PostAsync($"/api/probes/approve/{id}", content: null);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await person.GetFromJsonAsync<MeDto>("/api/me"))!.State.ShouldBe("approved");
    }

    [Test]
    public async Task Reject_WhenSelf_ShouldConflict()
    {
        var id = await IdOfAsync(Client);

        var response = await Client.PostAsync($"/api/probes/reject/{id}", content: null);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await Client.GetFromJsonAsync<MeDto>("/api/me"))!.State.ShouldBe("approved");
    }

    [Test]
    public async Task Approve_WhenUnknownId_ShouldReturn404()
    {
        var response = await Client.PostAsync($"/api/probes/approve/{Guid.NewGuid()}", content: null);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    // No route exposes the id yet (people admin comes later), so read it from the probe that echoes the signed-in person.
    private static async Task<Guid> IdOfAsync(HttpClient client)
        => (await client.GetFromJsonAsync<IdDto>("/api/probes/whoami"))!.Id;

    private sealed record IdDto(Guid Id);
}
