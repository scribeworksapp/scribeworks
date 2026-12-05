using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Recordings;

[TestFixture]
public class CreateRecordingTests : RecordingsFixture
{
    [Test]
    public async Task Create_WhenNew_ShouldReturn201()
    {
        var response = await Client.PostAsJsonAsync("/api/recordings", NewRequest("create-new"));

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var body = await JsonOf(response);
        ContractShape.AssertMatches(body, "recordings/create-response.json");
        body!["hasAudio"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task Create_WhenSameSourceAndExternalId_ShouldReturn200SameId()
    {
        var first = await CreateAsync(Client, NewRequest("create-twice"));

        var response = await Client.PostAsJsonAsync("/api/recordings", NewRequest("create-twice", title: "Ignored"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await JsonOf(response);
        ContractShape.AssertMatches(body, "recordings/create-response.json");
        body!["id"]!.GetValue<Guid>().ShouldBe(first);
        (await JsonOf(await Client.GetAsync($"/api/recordings/{first}")))!["title"]!.GetValue<string>().ShouldBe("Plaud · 5 Dec 07:15");
    }

    [Test]
    public async Task Create_WhenSameExternalIdOtherSource_ShouldBeANewRecording()
    {
        var plaud = await CreateAsync(Client, NewRequest("shared-id"));

        var file = await CreateAsync(Client, NewRequest("shared-id", sourceKind: "file"));

        file.ShouldNotBe(plaud);
    }

    [Test]
    public async Task Create_WhenAudioAlreadyUploaded_ShouldReportHasAudio()
    {
        var id = await CreateAsync(Client, NewRequest("create-with-audio"));
        (await PutAudioAsync(Client, id, [1, 2, 3])).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var response = await Client.PostAsJsonAsync("/api/recordings", NewRequest("create-with-audio"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await JsonOf(response))!["hasAudio"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task Create_WhenPending_ShouldReturn403()
    {
        using var pending = ClientFor(await TestUsers.PendingAsync("pending-create@example.test"));

        var response = await pending.PostAsJsonAsync("/api/recordings", NewRequest("pending"));

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("pending_approval");
    }

    [Test]
    public async Task Create_WhenAnonymous_ShouldReturn401()
    {
        var response = await AnonymousClient.PostAsJsonAsync("/api/recordings", NewRequest("anon"));

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [TestCase("plaud", "")]
    [TestCase("tape", "x")]
    public async Task Create_WhenInvalid_ShouldReturn400(string sourceKind, string externalId)
    {
        var response = await Client.PostAsJsonAsync("/api/recordings", NewRequest(externalId, sourceKind));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Create_WhenTitleIsBlank_ShouldReturn400()
    {
        var response = await Client.PostAsJsonAsync("/api/recordings", NewRequest("blank-title", title: "   "));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Create_WhenSegmentsMissing_ShouldReturn400()
    {
        var body = new JsonObject { ["sourceKind"] = "mic", ["sourceName"] = "Phone mic", ["externalId"] = "x", ["title"] = "t", ["recordedAt"] = "2026-12-05T07:15:00+07:00", ["durationMs"] = 5 };

        var response = await Client.PostAsJsonAsync("/api/recordings", body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }
}
