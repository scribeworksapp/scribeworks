using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Tests.Speakers;

// Through the probe controller (Probes/SpeakersProbeController).
[TestFixture]
public class SpeakerGuardTests : SpeakersFixture
{
    [Test]
    public async Task FindEditable_WhenOwnAndIdle_ShouldReturn200()
    {
        var id = await CreateAsync(Client, NewRequest("guard-own"));

        (await Client.GetAsync($"/api/probes/speakers/{id}/editable")).StatusCode.ShouldBe(HttpStatusCode.OK);
        await SetStateAsync(id, SpeakersState.Done, 100);
        (await Client.GetAsync($"/api/probes/speakers/{id}/editable")).StatusCode.ShouldBe(HttpStatusCode.OK);
        await SetStateAsync(id, SpeakersState.Failed, 0, "Nope.");
        (await Client.GetAsync($"/api/probes/speakers/{id}/editable")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task FindEditable_WhenAnotherPersons_ShouldReturn404()
    {
        var id = await CreateAsync(Client, NewRequest("guard-others"));
        using var other = ClientFor(await TestUsers.ApprovedAsync("guard-other@example.test"));

        (await other.GetAsync($"/api/probes/speakers/{id}/editable")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await other.GetAsync($"/api/probes/speakers/{id}/found")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task FindEditable_WhenDeleted_ShouldReturn404()
    {
        var id = await CreateAsync(Client, NewRequest("guard-deleted"));
        await Client.DeleteAsync($"/api/recordings/{id}");

        (await Client.GetAsync($"/api/probes/speakers/{id}/editable")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Client.GetAsync($"/api/probes/speakers/{id}/found")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [TestCase(SpeakersState.Queued)]
    [TestCase(SpeakersState.Running)]
    public async Task FindEditable_WhenQueuedOrRunning_ShouldReturn409SpeakersBusy(SpeakersState state)
    {
        var id = await CreateAsync(Client, NewRequest($"guard-busy-{state}"));
        await SetStateAsync(id, state, 10);

        var response = await Client.GetAsync($"/api/probes/speakers/{id}/editable");

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("speakers_busy");
    }

    [TestCase(SpeakersState.Queued)]
    [TestCase(SpeakersState.Running)]
    public async Task Find_WhenQueuedOrRunning_ShouldSkipTheBusyCheck(SpeakersState state)
    {
        var id = await CreateAsync(Client, NewRequest($"guard-find-{state}"));
        await SetStateAsync(id, state, 10);

        (await Client.GetAsync($"/api/probes/speakers/{id}/found")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    // A person the recording is shared with can read it but not change its speakers: the commands answer 404.
    private async Task<(Guid Id, Guid One, Guid Two, HttpClient Viewer)> SharedAsync(string key)
    {
        var id = await CreateAsync(Client, NewRequest(key));
        await SeedSpeakersAsync(id, (1, null, [0, 1]), (2, "Mara Okafor", [2]));
        var read = await ReadSpeakersAsync(id);
        var email = $"{key}@example.test";
        await TestUsers.ApprovedAsync(email);
        var viewer = ClientFor(email);
        var found = await Client.GetFromJsonAsync<PeopleSearchView>($"/api/people?q={Uri.EscapeDataString(email)}");
        var userId = found!.People.Single(p => p.Email == email).UserId;
        (await Client.PostAsJsonAsync($"/api/recordings/{id}/sharing/people", new AddSharePeopleRequest([userId]))).EnsureSuccessStatusCode();
        return (id, read.Speakers.Single(s => s.Number == 1).Id, read.Speakers.Single(s => s.Number == 2).Id, viewer);
    }

    [Test]
    public async Task Rename_WhenViewerOfASharedRecording_ShouldBe404AndKeepTheName()
    {
        var (id, one, _, viewer) = await SharedAsync("guard-viewer-rename");
        using var _ = viewer;

        (await viewer.GetAsync($"/api/recordings/{id}")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await viewer.PatchAsJsonAsync($"/api/recordings/{id}/speakers/{one}", new { name = "Nope" })).StatusCode.ShouldBe(HttpStatusCode.NotFound);

        (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == 1).Name.ShouldBeNull();
    }

    [Test]
    public async Task Merge_WhenViewerOfASharedRecording_ShouldBe404AndKeepBothSpeakers()
    {
        var (id, one, two, viewer) = await SharedAsync("guard-viewer-merge");
        using var _ = viewer;

        (await viewer.GetAsync($"/api/recordings/{id}")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await viewer.PostAsJsonAsync($"/api/recordings/{id}/speakers/{one}/merge", new { intoSpeakerId = two })).StatusCode.ShouldBe(HttpStatusCode.NotFound);

        (await ReadSpeakersAsync(id)).Speakers.Count.ShouldBe(2);
    }
}
