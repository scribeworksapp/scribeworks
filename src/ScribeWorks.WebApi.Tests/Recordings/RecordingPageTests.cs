using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Recordings;

[TestFixture]
public class RecordingPageTests : RecordingsFixture
{
    [Test]
    public async Task Page_WhenFound_ShouldMatchGolden()
    {
        // The golden has every field filled, so this recording has audio and a phone name.
        var id = await CreateAsync(Client, NewRequest("page-full"));
        await PutAudioAsync(Client, id, new byte[2048]);

        var response = await Client.GetAsync($"/api/recordings/{id}");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await JsonOf(response);
        ContractShape.AssertMatches(body, "recordings/recording-page.json");
        body!["recordedLabel"]!.GetValue<string>().ShouldBe("5 Dec 2026, 07:15");
        body["uploadedLabel"]!.GetValue<string>().ShouldBe("2 Jan 2026, 10:04");
        body["copiedLabel"]!.GetValue<string>().ShouldBe("5 Dec 2026, 08:12 · Pixel 9");
        body["transcribedLabel"]!.GetValue<string>().ShouldBe("5 Dec 2026, 08:29 · on Pixel 9");
        body["lengthLabel"]!.GetValue<string>().ShouldBe("1:02:03");
        body["sourceLabel"]!.GetValue<string>().ShouldBe("Plaud");
        body["words"]!.GetValue<int>().ShouldBe(14);
        body["audioUrl"]!.GetValue<string>().ShouldBe($"/api/recordings/{id}/audio");
        body["audioLabel"]!.GetValue<string>().ShouldBe("m4a · 2.0 KB");
        body["segments"]![1]!["timeLabel"]!.GetValue<string>().ShouldBe("00:00:04");
        body["segments"]![2]!["timeLabel"]!.GetValue<string>().ShouldBe("01:02:02");
    }

    [Test]
    public async Task Page_WhenNoAudioAndNoPhoneName_ShouldBeNull()
    {
        var id = await CreateAsync(Client, NewRequest("page-bare", sourceKind: "mic", phoneName: null) with { CopiedAt = null, TranscribedAt = null });

        var body = await JsonOf(await Client.GetAsync($"/api/recordings/{id}"));

        body!["audioUrl"].ShouldBeNull();
        body["audioLabel"].ShouldBeNull();
        body["phoneName"].ShouldBeNull();
        body["copiedLabel"].ShouldBeNull();
        body["transcribedLabel"].ShouldBeNull();
        body["sourceLabel"]!.GetValue<string>().ShouldBe("Phone mic");
    }

    [Test]
    public async Task Page_WhenOthers_ShouldReturn404()
    {
        var id = await CreateAsync(Client, NewRequest("page-others"));
        using var other = ClientFor(await TestUsers.ApprovedAsync("page-other@example.test"));

        (await other.GetAsync($"/api/recordings/{id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Page_WhenUnknown_ShouldReturn404()
    {
        (await Client.GetAsync($"/api/recordings/{Guid.NewGuid()}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Rename_WhenValid_ShouldReturnUpdatedView()
    {
        var id = await CreateAsync(Client, NewRequest("rename-ok"));
        await PutAudioAsync(Client, id, [1, 2, 3]);

        var response = await Client.PatchAsJsonAsync($"/api/recordings/{id}", new RenameRecordingRequest("  Roadmap kickoff  "));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await JsonOf(response);
        ContractShape.AssertMatches(body, "recordings/recording-page.json");
        body!["title"]!.GetValue<string>().ShouldBe("Roadmap kickoff");
        (await JsonOf(await Client.GetAsync($"/api/recordings/{id}")))!["title"]!.GetValue<string>().ShouldBe("Roadmap kickoff");
    }

    [TestCase("")]
    [TestCase("   ")]
    public async Task Rename_WhenBlank_ShouldReturn400(string title)
    {
        var id = await CreateAsync(Client, NewRequest("rename-blank-" + title.Length));

        var response = await Client.PatchAsJsonAsync($"/api/recordings/{id}", new RenameRecordingRequest(title));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Rename_WhenOthers_ShouldReturn404()
    {
        var id = await CreateAsync(Client, NewRequest("rename-others"));
        using var other = ClientFor(await TestUsers.ApprovedAsync("rename-other@example.test"));

        var response = await other.PatchAsJsonAsync($"/api/recordings/{id}", new RenameRecordingRequest("Mine now"));

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
