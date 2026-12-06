using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Recordings.Contracts;

namespace ScribeWorks.WebApi.Tests.Recordings;

[TestFixture]
public class CreateRecordingStartedFromTests : RecordingsFixture
{
    [Test]
    public async Task Create_WhenStartedFromLockScreen_ShouldShowOnRowAndPage()
    {
        var id = await CreateAsync(Client, NewRequest("sf-lock") with { StartedFrom = "lockScreen" });

        (await PageFlagAsync(Client, id)).ShouldBeTrue();
        (await RowFlagAsync(Client, id)).ShouldBeTrue();
    }

    [Test]
    public async Task Create_WhenStartedFromOmitted_ShouldBeFalse()
    {
        var id = await CreateAsync(Client, NewRequest("sf-omitted"));

        (await PageFlagAsync(Client, id)).ShouldBeFalse();
        (await RowFlagAsync(Client, id)).ShouldBeFalse();
    }

    [Test]
    public async Task Create_WhenStartedFromApp_ShouldBeFalse()
    {
        var id = await CreateAsync(Client, NewRequest("sf-app") with { StartedFrom = "app" });

        (await PageFlagAsync(Client, id)).ShouldBeFalse();
        (await RowFlagAsync(Client, id)).ShouldBeFalse();
    }

    [Test]
    public async Task Create_WhenStartedFromUnknown_ShouldAnswer400()
    {
        var response = await Client.PostAsJsonAsync("/api/recordings", NewRequest("sf-unknown") with { StartedFrom = "siri" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).ShouldContain("startedFrom", Case.Insensitive);
    }

    [Test]
    public async Task Create_WhenSharedRecordingStartedFromLockScreen_ShouldShowOnViewersRow()
    {
        var id = await CreateAsync(Client, NewRequest("sf-shared") with { StartedFrom = "lockScreen" });
        var email = "sf-shared-viewer@example.test";
        await TestUsers.ApprovedAsync(email);
        var viewer = ClientFor(email);
        (await ShareAsync(Client, id, await UserIdOfAsync(Client, email))).EnsureSuccessStatusCode();

        (await RowFlagAsync(viewer, id)).ShouldBeTrue();
        (await PageFlagAsync(viewer, id)).ShouldBeTrue();
    }

    private static async Task<bool> PageFlagAsync(HttpClient client, Guid id)
    {
        var body = await JsonOf(await client.GetAsync($"/api/recordings/{id}"));
        return body!["startedFromLockScreen"]!.GetValue<bool>();
    }

    private static async Task<bool> RowFlagAsync(HttpClient client, Guid id)
    {
        var body = await JsonOf(await client.GetAsync("/api/recordings?owner=all"));
        var row = body!["rows"]!.AsArray().Single(r => r!["id"]!.GetValue<Guid>() == id);
        return row!["startedFromLockScreen"]!.GetValue<bool>();
    }
}
