using System.Net;

namespace ScribeWorks.WebApi.Tests.Recordings;

[TestFixture]
public class DeleteTests : RecordingsFixture
{
    [Test]
    public async Task Delete_WhenOwn_ShouldHideEverywhere()
    {
        var id = await CreateAsync(Client, NewRequest("delete-own"));
        await PutAudioAsync(Client, id, [1, 2, 3]);

        var response = await Client.DeleteAsync($"/api/recordings/{id}");

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await Client.GetAsync($"/api/recordings/{id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Client.GetAsync($"/api/recordings/{id}/audio")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Client.GetAsync($"/api/recordings/{id}/transcript?format=txt")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        var list = await JsonOf(await Client.GetAsync("/api/recordings"));
        list!["rows"]!.AsArray().Select(row => row!["id"]!.GetValue<Guid>()).ShouldNotContain(id);
    }

    [Test]
    public async Task Delete_WhenOthers_ShouldReturn404()
    {
        var id = await CreateAsync(Client, NewRequest("delete-others"));
        using var other = ClientFor(await TestUsers.ApprovedAsync("delete-other@example.test"));

        (await other.DeleteAsync($"/api/recordings/{id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);

        (await Client.GetAsync($"/api/recordings/{id}")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Delete_WhenAlreadyDeleted_ShouldReturn404()
    {
        var id = await CreateAsync(Client, NewRequest("delete-twice"));
        await Client.DeleteAsync($"/api/recordings/{id}");

        (await Client.DeleteAsync($"/api/recordings/{id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
