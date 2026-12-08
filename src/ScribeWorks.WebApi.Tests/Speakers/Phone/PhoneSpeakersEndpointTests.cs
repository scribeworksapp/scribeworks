using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Tests.Speakers.Phone;

// PUT /api/recordings/{id}/speakers/phone while its service is the placeholder: the statuses only.
[TestFixture]
public class PhoneSpeakersEndpointTests : PhoneSpeakersFixture
{
    [Test]
    public async Task Put_WhenTheBodyIsGood_ShouldBe204()
    {
        var id = await CreateWithPhoneSpeakersAsync("endpoint-204");

        var response = await PutPhoneSpeakersAsync(id, PutBody());

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
    }

    [Test]
    public async Task Put_WhenASpeakerIsOutsideTheCount_ShouldBe400InvalidRequest()
    {
        var id = await CreateWithPhoneSpeakersAsync("endpoint-400-speaker");
        var body = PutBody();
        body["segments"]![0] = 9;

        var response = await PutPhoneSpeakersAsync(id, body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("invalid_request");
    }

    [Test]
    public async Task Put_WhenSegmentsAreNotTheLineCount_ShouldBe400InvalidRequest()
    {
        var id = await CreateWithPhoneSpeakersAsync("endpoint-400-lines");
        var body = PutBody();
        body["segments"]!.AsArray().RemoveAt(0);

        var response = await PutPhoneSpeakersAsync(id, body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("invalid_request");
    }

    [Test]
    public async Task Put_WhenThereIsNoSpeakersBlock_ShouldBe400InvalidRequest()
    {
        var id = await CreateWithPhoneSpeakersAsync("endpoint-400-missing");

        var response = await PutPhoneSpeakersAsync(id, new JsonObject { ["segments"] = new JsonArray() });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("invalid_request");
    }

    [Test]
    public async Task Put_WhenTheRecordingIsAnotherPersons_ShouldBe404()
    {
        var id = await CreateWithPhoneSpeakersAsync("endpoint-404");
        using var other = ClientFor(await TestUsers.ApprovedAsync("phone-speakers-other@example.test"));

        var response = await other.PutAsJsonAsync($"/api/recordings/{id}/speakers/phone", PutBody());

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Put_WhenARunIsQueued_ShouldBe409SpeakersBusy()
    {
        var id = await CreateWithPhoneSpeakersAsync("endpoint-409");
        await SetStateAsync(id, SpeakersState.Queued);

        var response = await PutPhoneSpeakersAsync(id, PutBody());

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe(SpeakerGuard.BUSY);
    }

    [Test]
    public async Task Put_WhenSignedOut_ShouldBe401()
    {
        var response = await AnonymousClient.PutAsJsonAsync($"/api/recordings/{Guid.NewGuid()}/speakers/phone", PutBody());

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }
}
