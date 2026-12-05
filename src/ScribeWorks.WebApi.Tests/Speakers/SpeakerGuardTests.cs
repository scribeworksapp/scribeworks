using System.Net;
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
}
