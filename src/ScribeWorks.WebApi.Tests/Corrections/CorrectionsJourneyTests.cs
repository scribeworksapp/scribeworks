using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Features.Cleanup.Contracts;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Corrections;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Agents.Mcp;
using ScribeWorks.WebApi.Tests.Cleanup.Pipeline;
using ScribeWorks.WebApi.Tests.Webhooks;

namespace ScribeWorks.WebApi.Tests.Corrections;

// One journey through the real server, over HTTP, for the whole of correcting a transcript (SCR-1425): a person joins Help improve
// transcription, corrects a misheard word, and every reader gets it; Clean up again and Transcribe again keep it; the admin counts
// it under its speech model; and when the person turns the program off the admin figures drop it but the transcript keeps the word.
// The real clean-up worker runs with the engine faked, and every step goes through HTTP. After each step that writes the history,
// TranscriptHistory.Rebuild must still give back the line as it was first heard (C1).
[TestFixture]
[CancelAfter(120000)]
public class CorrectionsJourneyTests : PipelineFixture
{
    private const string EMAIL = "corrections-journey@example.test";
    private const string HEARD = "cube control";
    private const string WRITTEN = "kubectl";
    private const string RAW_HEARD = "we deploy with cube control today";
    private const string RAW_WRITTEN = "we deploy with kubectl today";
    private const string CLEAN_HEARD = "We deploy with cube control today.";
    private const string CLEAN_WRITTEN = "We deploy with kubectl today.";
    private const string MODEL = "whisper-small";

    private readonly string _blobPath = Path.Combine(Path.GetTempPath(), $"scribe-works-blobs-{Guid.NewGuid():N}");

    protected override Dictionary<string, string?> ExtraConfig => new() { ["SCRIBEWORKS_BLOB_PATH"] = _blobPath };

    [OneTimeTearDown]
    public void DeleteBlobs()
    {
        if (Directory.Exists(_blobPath))
        {
            Directory.Delete(_blobPath, recursive: true);
        }
    }

    private static CleanupOutput CleanAs(CleanupInput input, string text)
        => new([.. input.Segments.Select(s => new CleanSegmentResult(s.Index, s.Index == 0 ? text : s.Text, false, false, []))], [], 0, 0, 0, 0, input.Route.Primary, false);

    private static async Task<JsonNode> PageAsync(HttpClient person, Guid id) => (await person.GetFromJsonAsync<JsonNode>($"/api/recordings/{id}"))!;

    private static async Task<string> DownloadAsync(HttpClient person, Guid id, string version)
        => await (await person.GetAsync($"/api/recordings/{id}/transcript?format=txt&version={version}")).Content.ReadAsStringAsync();

    // The line as it was before its oldest change, rebuilt from the stored rows (newest first), the way CorrectionsSurviveTests does.
    private async Task<string> RebuiltAsync(Guid id)
    {
        var rows = (await CorrectionsArrange.RowsAsync(Factory.Services, id)).Where(r => r.SegmentIndex == 0).OrderByDescending(r => r.At).ThenByDescending(r => r.Kind == CorrectionKind.Undo).ToList();
        return TranscriptHistory.Rebuild(await CorrectionsArrange.RawAsync(Factory.Services, id, 0), rows);
    }

    private static async Task<CorrectionsPageView> AdminAsync(HttpClient admin) => (await admin.GetFromJsonAsync<CorrectionsPageView>("/api/admin/corrections?days=90"))!;

    private static async Task<Guid> UploadWithDetailsAsync(HttpClient person)
    {
        var request = new CreateRecordingRequest(
            "plaud", "Plaud NotePin", "corrections-journey", "Deploy call",
            new DateTimeOffset(2026, 12, 5, 7, 15, 0, TimeSpan.FromHours(7)), 60_000, "Pixel 9", "en", MODEL,
            [new SegmentInput(0, 4200, RAW_HEARD), new SegmentInput(4200, 9800, "then we ship it.")],
            TranscribedAt: new DateTimeOffset(2026, 12, 5, 8, 29, 0, TimeSpan.FromHours(7)),
            Transcription: new TranscriptionDetailsInput("small-v3", "1.4.0", "Android 15", new DateTimeOffset(2026, 12, 5, 8, 29, 0, TimeSpan.FromHours(7)), 91_000, 1, 0, true));
        var response = await person.PostAsJsonAsync("/api/recordings", request);
        response.StatusCode.ShouldBe(HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        var id = (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
        var content = new ByteArrayContent([1, 2, 3]);
        content.Headers.TryAddWithoutValidation("Content-Type", "audio/mp4");
        (await person.PutAsync($"/api/recordings/{id}/audio", content)).EnsureSuccessStatusCode();
        return id;
    }

    // The upload queues a clean-up, which the host's real worker runs with the faked engine. The script is set before the upload so the
    // worker never reads the default one, and the test reads nothing until the worker is idle.
    private async Task<Guid> UploadAndCleanAsync(HttpClient person, string cleanLine)
    {
        Engine.Script = input => CleanAs(input, cleanLine);
        var id = await UploadWithDetailsAsync(person);
        await Work.WhenIdleAsync();
        return id;
    }

    // The phone's Transcribe again with the same words at the same time. The audio starts a speakers run and the server answers 409
    // until it has ended (transcript_busy), so the phone (and this test) tries again.
    private async Task TranscribeAgainAsync(HttpClient person, Guid id)
    {
        var body = new
        {
            phoneName = "Pixel 10",
            language = "en",
            engine = "whisper-medium",
            transcribedAt = "2026-12-06T09:40:00+07:00",
            transcription = new { modelFileVersion = "medium-v3", appVersion = "1.4.0", osVersion = "Android 15", transcribingMs = 120_000, vocabularyHints = true },
            segments = new[] { new { startMs = 0, endMs = 4200, text = RAW_HEARD }, new { startMs = 4200, endMs = 9800, text = "then we ship it." } },
        };
        await new WebhookKit(Factory.Services, Clock).EventuallyAsync(
            async () =>
            {
                using var response = await person.PutAsJsonAsync($"/api/recordings/{id}/transcript", body);
                var text = await response.Content.ReadAsStringAsync();
                if (response.StatusCode == HttpStatusCode.Conflict && JsonNode.Parse(text)!["error"]!.GetValue<string>() == "transcript_busy")
                {
                    return false;
                }

                response.StatusCode.ShouldBe(HttpStatusCode.NoContent, text);
                return true;
            },
            "the server takes the new transcript");
        await Work.WhenIdleAsync();
    }

    [Test]
    public async Task Journey_WhenAPersonCorrectsAWord_ShouldReachEveryReaderSurviveReRunsAndLeaveTheAdminFiguresWhenTheyLeave()
    {
        await TestUsers.ApprovedAsync(EMAIL);
        using var person = ClientFor(EMAIL);
        await using var agent = await McpTestClient.ForAgentAsync(this, EMAIL, "read");
        var id = await UploadAndCleanAsync(person, CLEAN_HEARD);

        (await DownloadAsync(person, id, "clean")).ShouldContain(CLEAN_HEARD);

        // Join (the recording has audio on the server, D22).
        var joined = await person.PutAsJsonAsync("/api/settings/improve-transcription", new SetImproveTranscriptionRequest(true));
        joined.StatusCode.ShouldBe(HttpStatusCode.OK, await joined.Content.ReadAsStringAsync());
        (await joined.Content.ReadFromJsonAsync<ImproveTranscriptionView>())!.Joined.ShouldBeTrue();
        (await PageAsync(person, id))["canCorrect"]!.GetValue<bool>().ShouldBeTrue();

        // Correct the misheard word on the raw view. The test clock is frozen, so it moves on before each step that writes a row.
        string[] AllTexts(JsonNode page) => [.. page["segments"]!.AsArray().Select(s => s!["text"]!.GetValue<string>())];
        Clock.Advance(TimeSpan.FromMinutes(1));
        var corrected = await person.PostAsJsonAsync($"/api/recordings/{id}/segments/0/correction", new CorrectLineRequest("raw", RAW_WRITTEN, RAW_HEARD));
        corrected.StatusCode.ShouldBe(HttpStatusCode.OK, await corrected.Content.ReadAsStringAsync());
        var result = (await corrected.Content.ReadFromJsonAsync<CorrectionResultView>())!;
        result.WriteAs.ShouldNotBeNull().WriteAs.ShouldBe(WRITTEN);
        result.WriteAs.HeardAs.ShouldBe(HEARD);
        result.Page.Segments[0].Text.ShouldBe(RAW_WRITTEN);
        (await RebuiltAsync(id)).ShouldBe(RAW_HEARD);

        // Undo (D25): the old words come back; correcting again carries on.
        Clock.Advance(TimeSpan.FromMinutes(1));
        var undone = await person.PostAsync($"/api/recordings/{id}/corrections/{result.CorrectionId}/undo", null);
        undone.StatusCode.ShouldBe(HttpStatusCode.OK, await undone.Content.ReadAsStringAsync());
        AllTexts(await PageAsync(person, id))[0].ShouldBe(RAW_HEARD);
        (await DownloadAsync(person, id, "clean")).ShouldContain(CLEAN_HEARD);
        (await RebuiltAsync(id)).ShouldBe(RAW_HEARD);
        Clock.Advance(TimeSpan.FromMinutes(1));
        (await person.PostAsJsonAsync($"/api/recordings/{id}/segments/0/correction", new CorrectLineRequest("raw", RAW_WRITTEN, RAW_HEARD))).StatusCode.ShouldBe(HttpStatusCode.OK);

        // The page, the downloads (raw and clean), search and the MCP transcript read all return the new word.
        AllTexts(await PageAsync(person, id))[0].ShouldBe(RAW_WRITTEN);
        (await DownloadAsync(person, id, "raw")).ShouldContain(RAW_WRITTEN);
        (await DownloadAsync(person, id, "raw")).ShouldNotContain(HEARD);
        (await DownloadAsync(person, id, "clean")).ShouldContain(CLEAN_WRITTEN);
        await AssertAgentSeesAsync(agent, id, RAW_WRITTEN, CLEAN_WRITTEN);
        (await RebuiltAsync(id)).ShouldBe(RAW_HEARD);

        // Clean up again through the web's route, and the model hears the old words once more: clean-up reads the corrected raw line
        // and the correction is put back in the clean line (D20).
        var inputs = Engine.Inputs.Count;
        Clock.Advance(TimeSpan.FromMinutes(1));
        (await person.PostAsJsonAsync($"/api/recordings/{id}/cleanup", new CleanupRequest(null, null))).StatusCode.ShouldBe(HttpStatusCode.Accepted);
        await Work.WhenIdleAsync();
        Engine.Inputs.Count.ShouldBe(inputs + 1);
        Engine.Inputs[^1].Segments[0].Text.ShouldBe(RAW_WRITTEN);
        AllTexts(await PageAsync(person, id))[0].ShouldBe(RAW_WRITTEN);
        (await DownloadAsync(person, id, "clean")).ShouldContain(CLEAN_WRITTEN);
        (await DownloadAsync(person, id, "clean")).ShouldNotContain(HEARD);
        (await RebuiltAsync(id)).ShouldBe(RAW_HEARD);

        // The admin page counts the one correction as misheard under the speech model; the undone one and the restore are not counted (C1, W13).
        var admin = await AdminAsync(Client);
        admin.JoinedCount.ShouldBe(1);
        admin.Totals.Total.ShouldBe(1);
        admin.Totals.Misheard.ShouldBe(1);
        admin.Words.ShouldHaveSingleItem().WriteAs.ShouldBe(WRITTEN);
        admin.Words[0].HeardAs.Select(h => h.Text).ShouldBe([HEARD]);
        var byModel = admin.ByModel.ShouldHaveSingleItem();
        (byModel.Model, byModel.Corrections).ShouldBe((MODEL, 1));
        admin.Recordings.ShouldHaveSingleItem().Corrections.ShouldBe(1);

        // Transcribe again with the same wrong words at the same time: the correction is put back (D5), still under the first model.
        Clock.Advance(TimeSpan.FromMinutes(1));
        await TranscribeAgainAsync(person, id);
        AllTexts(await PageAsync(person, id))[0].ShouldBe(RAW_WRITTEN);
        (await DownloadAsync(person, id, "clean")).ShouldContain(CLEAN_WRITTEN);
        await AssertAgentSeesAsync(agent, id, RAW_WRITTEN, CLEAN_WRITTEN);
        (await RebuiltAsync(id)).ShouldBe(RAW_HEARD);
        var again = await AdminAsync(Client);
        again.Totals.Total.ShouldBe(1);
        var againModel = again.ByModel.ShouldHaveSingleItem();
        (againModel.Model, againModel.Corrections).ShouldBe((MODEL, 1));

        // Turn it off: the admin figures leave the person out, and the transcript keeps the corrected word (D16).
        var left = await person.PutAsJsonAsync("/api/settings/improve-transcription", new SetImproveTranscriptionRequest(false));
        left.StatusCode.ShouldBe(HttpStatusCode.OK, await left.Content.ReadAsStringAsync());
        var after = await AdminAsync(Client);
        after.JoinedCount.ShouldBe(0);
        after.Totals.Total.ShouldBe(0);
        after.Words.ShouldBeEmpty();
        after.ByModel.ShouldBeEmpty();
        after.Recordings.ShouldBeEmpty();
        var finalPage = await PageAsync(person, id);
        AllTexts(finalPage)[0].ShouldBe(RAW_WRITTEN);
        finalPage["canCorrect"]!.GetValue<bool>().ShouldBeFalse();
        (await DownloadAsync(person, id, "raw")).ShouldContain(RAW_WRITTEN);
        (await RebuiltAsync(id)).ShouldBe(RAW_HEARD);
    }

    // Search finds the line by the new word and the old words are gone; get_transcript reads the new line.
    private static async Task AssertAgentSeesAsync(McpTestClient agent, Guid id, string rawLine, string cleanLine)
    {
        var (searchError, search) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = WRITTEN });
        searchError.ShouldBeFalse();
        search.GetProperty("hits").EnumerateArray().Any(h => h.GetProperty("recording").GetProperty("id").GetGuid() == id).ShouldBeTrue();
        var (oldError, old) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = HEARD });
        oldError.ShouldBeFalse();
        old.GetProperty("hits").EnumerateArray().Any(h => h.TryGetProperty("line", out var l) && l.ValueKind == JsonValueKind.Object).ShouldBeFalse();

        // No version means clean (D5), and version raw still reads the raw line.
        var (transcriptError, transcript) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id });
        transcriptError.ShouldBeFalse();
        transcript.GetProperty("lines").EnumerateArray().First().GetProperty("text").GetString().ShouldBe(cleanLine);
        var (rawError, raw) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id, version = "raw" });
        rawError.ShouldBeFalse();
        raw.GetProperty("lines").EnumerateArray().First().GetProperty("text").GetString().ShouldBe(rawLine);
    }
}
