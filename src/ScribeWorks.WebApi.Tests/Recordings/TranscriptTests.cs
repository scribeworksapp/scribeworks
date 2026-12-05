using System.Net;

namespace ScribeWorks.WebApi.Tests.Recordings;

[TestFixture]
public class TranscriptTests : RecordingsFixture
{
    private async Task<(Guid Id, HttpResponseMessage Response)> ExportAsync(string externalId, string format, string title = "Plaud · 5 Dec 07:15")
    {
        var id = await CreateAsync(Client, NewRequest(externalId, title: title));
        return (id, await Client.GetAsync($"/api/recordings/{id}/transcript?format={format}"));
    }

    [Test]
    public async Task Transcript_WhenSrt_ShouldHaveTimedCues()
    {
        var (_, response) = await ExportAsync("tr-srt", "srt");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await response.Content.ReadAsStringAsync();
        body.ShouldStartWith("1\n00:00:00,000 --> 00:00:04,200\nOkay, let's start with the roadmap.\n\n2\n00:00:04,200 --> 00:00:09,800\n");
        body.ShouldContain("3\n01:02:02,000 --> 01:02:03,000\nThanks everyone.");
    }

    [Test]
    public async Task Transcript_WhenVtt_ShouldStartWithWebvtt()
    {
        var (_, response) = await ExportAsync("tr-vtt", "vtt");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await response.Content.ReadAsStringAsync();
        body.ShouldStartWith("WEBVTT\n\n00:00:00.000 --> 00:00:04.200\nOkay, let's start with the roadmap.");
    }

    [Test]
    public async Task Transcript_WhenTxt_ShouldBePlainLines()
    {
        var (_, response) = await ExportAsync("tr-txt", "txt");

        (await response.Content.ReadAsStringAsync()).ShouldBe("Okay, let's start with the roadmap.\nFirst item is the mobile release.\nThanks everyone.\n");
    }

    [Test]
    public async Task Transcript_WhenMd_ShouldHaveTitleDetailsAndTimedLines()
    {
        var (_, response) = await ExportAsync("tr-md", "md");

        var body = await response.Content.ReadAsStringAsync();
        body.ShouldStartWith("# Plaud · 5 Dec 07:15\n");
        body.ShouldContain("- Source: Plaud");
        body.ShouldContain("[00:00] Okay, let's start with the roadmap.");
        body.ShouldContain("[1:02:02] Thanks everyone.");
    }

    [Test]
    public async Task Transcript_WhenTitleHasUnsafeCharacters_ShouldSanitiseFileName()
    {
        var (_, response) = await ExportAsync("tr-name", "txt", "Q4: plan/review?");

        response.Content.Headers.ContentDisposition!.DispositionType.ShouldBe("attachment");
        response.Content.Headers.ContentDisposition.FileName.ShouldBe("Q4_ plan_review_.txt");
    }

    [Test]
    public async Task Transcript_WhenUnknownFormat_ShouldReturn400()
    {
        var (_, response) = await ExportAsync("tr-bad", "docx");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Transcript_WhenNoFormat_ShouldReturn400()
    {
        var id = await CreateAsync(Client, NewRequest("tr-none"));

        (await Client.GetAsync($"/api/recordings/{id}/transcript")).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Transcript_WhenOthersRecording_ShouldReturn404()
    {
        var id = await CreateAsync(Client, NewRequest("tr-others"));
        using var other = ClientFor(await TestUsers.ApprovedAsync("tr-other@example.test"));

        (await other.GetAsync($"/api/recordings/{id}/transcript?format=txt")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
