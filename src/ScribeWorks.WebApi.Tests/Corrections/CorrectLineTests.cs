using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Agents.Search;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Corrections;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Recordings.Contracts;

namespace ScribeWorks.WebApi.Tests.Corrections;

// Saving a correction (SCR-1457): both stored texts change in one save and one history row says what changed.
[TestFixture]
public class CorrectLineTests : CorrectionsFixture
{
    private const string LINE = "Okay, let's start with the roadmap.";

    private static string CorrectUrl(Guid id, int index = 0) => $"/api/recordings/{id}/segments/{index}/correction";

    private IServiceProvider Services => Factory.Services;

    protected override Dictionary<string, string?> ExtraConfig => new(base.ExtraConfig) { ["SCRIBEWORKS_PUBLIC_URL"] = "https://scribe.example.test" };

    private static async Task<JsonNode> BodyAsync(HttpResponseMessage response) => (await response.Content.ReadFromJsonAsync<JsonNode>())!;

    private static async Task<RecordingPageView> PageAsync(HttpClient client, Guid id) => (await client.GetFromJsonAsync<RecordingPageView>($"/api/recordings/{id}"))!;

    [Test]
    public async Task Correct_WhenJoinedAndAudio_ShouldChangeRawAndCleanAndLogOneRow()
    {
        var (client, id, line) = await JoinedWithRecordingAsync("correct-ok");
        using var _ = client;
        await CorrectionsArrange.CleanedAsync(Services, id);

        var response = await client.PostAsJsonAsync(CorrectUrl(id), CorrectionOf(line));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await BodyAsync(response);
        var rows = await CorrectionsArrange.RowsAsync(Services, id);
        var row = rows.ShouldHaveSingleItem();
        body["correctionId"]!.GetValue<Guid>().ShouldBe(row.Id);
        (await CorrectionsArrange.RawAsync(Services, id, 0)).ShouldBe("Okay, let us start with the roadmap.");
        (await CorrectionsArrange.CleanAsync(Services, id, 0)).ShouldBe("Okay, let us start with the roadmap.");
        row.RawAfter.ShouldContain("let us");
        row.RawBefore.ShouldContain("let's");
        row.CleanAfter.ShouldNotBeNull().ShouldContain("let us");
        row.CleanCharStart.ShouldBe(row.CharStart);
        row.SegmentIndex.ShouldBe(0);
        row.State.ShouldBe(CorrectionState.Applied);
        row.Language.ShouldBe("en");
        row.CleanupMode.ShouldNotBeNull();
        row.CleanupModel.ShouldBe("clean-model");
        row.TranscriptionRunId.ShouldBe(await CorrectionsArrange.ReadAsync(Services, db => db.TranscriptionRuns.Where(r => r.RecordingId == id).Select(r => r.Id).SingleAsync()));
        var page = body["page"]!;
        page["segments"]![0]!["text"]!.GetValue<string>().ShouldBe("Okay, let us start with the roadmap.");
    }

    [Test]
    public async Task Correct_WhenWordIsSwapped_ShouldOfferTheVocabularyRule()
    {
        var (client, id, _) = await JoinedWithRecordingAsync("correct-swap");
        using var _ = client;
        var line = await CorrectionsArrange.RawAsync(Services, id, 1);

        var response = await client.PostAsJsonAsync(CorrectUrl(id, 1), new CorrectLineRequest("raw", line.Replace("mobile", "module", StringComparison.Ordinal), line));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await BodyAsync(response);
        body["writeAs"]!["heardAs"]!.GetValue<string>().ShouldBe("mobile");
        body["writeAs"]!["writeAs"]!.GetValue<string>().ShouldBe("module");
        (await CorrectionsArrange.RowsAsync(Services, id)).Single().Kind.ShouldBe(CorrectionKind.Misheard);
    }

    [Test]
    public async Task Correct_WhenAPhraseIsSwappedForAWord_ShouldOfferTheRuleWithoutPunctuation()
    {
        var (client, id, _) = await JoinedWithRecordingAsync("correct-phrase");
        using var _ = client;
        await CorrectionsArrange.SetRawAsync(Services, id, 0, "I ran cube control rollout restart.");
        var kubectl = await client.PostAsJsonAsync(CorrectUrl(id), new CorrectLineRequest("raw", "I ran kubectl rollout restart.", "I ran cube control rollout restart."));
        var body = await BodyAsync(kubectl);
        body["writeAs"]!["heardAs"]!.GetValue<string>().ShouldBe("cube control");
        body["writeAs"]!["writeAs"]!.GetValue<string>().ShouldBe("kubectl");

        await CorrectionsArrange.SetRawAsync(Services, id, 0, "We flew to Paris.");
        var rome = await BodyAsync(await client.PostAsJsonAsync(CorrectUrl(id), new CorrectLineRequest("raw", "We flew to Rome.", "We flew to Paris.")));
        rome["writeAs"]!["heardAs"]!.GetValue<string>().ShouldBe("Paris");
        rome["writeAs"]!["writeAs"]!.GetValue<string>().ShouldBe("Rome");
    }

    [Test]
    public async Task Correct_WhenNoMatch_ShouldReplaceWholeLineAndKeepRaw()
    {
        var (client, id, _) = await JoinedWithRecordingAsync("correct-whole");
        using var _ = client;
        var fix = new CleanSegmentFix(7, 12, Guid.NewGuid(), "dewey", "Dewey", "mine");
        await CorrectionsArrange.SetRawAsync(Services, id, 0, "we met dooey today");
        await CorrectionsArrange.CleanedAsync(Services, id, new Dictionary<int, string> { [0] = "We met Dewey today" }, [fix]);

        var response = await client.PostAsJsonAsync(CorrectUrl(id), new CorrectLineRequest("clean", "We met Dewi today", "We met Dewey today"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await BodyAsync(response))["writeAs"].ShouldBeNull();
        (await CorrectionsArrange.RawAsync(Services, id, 0)).ShouldBe("We met Dewi today");
        var clean = await CorrectionsArrange.ReadAsync(Services, db => db.CleanSegments.AsNoTracking().SingleAsync(c => c.RecordingId == id && c.Index == 0));
        clean.Text.ShouldBe("We met Dewi today");
        clean.KeptRaw.ShouldBeTrue();
        clean.Fixes.ShouldBeEmpty();
        (await CorrectionsArrange.ReadAsync(Services, db => db.CleanTranscripts.AsNoTracking().Where(t => t.RecordingId == id).Select(t => t.VocabularyFixes).SingleAsync())).ShouldBe(0);
        var row = (await CorrectionsArrange.RowsAsync(Services, id)).Single();
        row.WholeLine.ShouldBeTrue();
        row.RawBefore.ShouldBe("we met dooey today");
        row.RawAfter.ShouldBe("We met Dewi today");
        row.CleanBefore.ShouldBe("We met Dewey today");
        row.CleanAfter.ShouldBe("We met Dewi today");
        TranscriptHistory.Rebuild("We met Dewi today", [row]).ShouldBe("we met dooey today");
    }

    [Test]
    public async Task Correct_WhenExpectedTextIsStale_ShouldReturnLineChangedWithCurrentText()
    {
        var (client, id, line) = await JoinedWithRecordingAsync("correct-stale");
        using var _ = client;

        var response = await client.PostAsJsonAsync(CorrectUrl(id), new CorrectLineRequest("raw", "Something else entirely", "An older reading"));

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        var body = await BodyAsync(response);
        body["error"]!.GetValue<string>().ShouldBe("line_changed");
        body["currentText"]!.GetValue<string>().ShouldBe(line);
        (await CorrectionsArrange.RowsAsync(Services, id)).ShouldBeEmpty();
        (await CorrectionsArrange.RawAsync(Services, id, 0)).ShouldBe(line);
    }

    [Test]
    public async Task Correct_WhenCleanupRunning_ShouldReturnCleanupRunning()
    {
        var (client, id, line) = await JoinedWithRecordingAsync("correct-running");
        using var _ = client;
        await CorrectionsArrange.CleanedAsync(Services, id, state: CleanTranscriptState.Queued);

        var response = await client.PostAsJsonAsync(CorrectUrl(id), CorrectionOf(line));

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await BodyAsync(response))["error"]!.GetValue<string>().ShouldBe("cleanup_running");
        (await CorrectionsArrange.RowsAsync(Services, id)).ShouldBeEmpty();
    }

    [Test]
    public async Task Correct_WhenTextEmpty_ShouldRemoveLine()
    {
        var (client, id, line) = await JoinedWithRecordingAsync("correct-empty");
        using var _ = client;
        await CorrectionsArrange.CleanedAsync(Services, id);
        var before = (await PageAsync(client, id)).Words;

        var response = await client.PostAsJsonAsync(CorrectUrl(id), new CorrectLineRequest("raw", string.Empty, line));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var page = await PageAsync(client, id);
        page.Segments.Select(s => s.Index).ShouldBe([1, 2]);
        page.Words.ShouldBe(before - 6);
        (await CorrectionsArrange.CleanAsync(Services, id, 0)).ShouldBeNull();
        var row = (await CorrectionsArrange.RowsAsync(Services, id)).Single();
        row.Kind.ShouldBe(CorrectionKind.Removed);
        row.RawBefore.ShouldBe(line);
        row.RawAfter.ShouldBeEmpty();
        row.RemovedLineJson.ShouldNotBeNull();
        TranscriptHistory.Rebuild(string.Empty, [row]).ShouldBe(line);
    }

    [TestCase("   ")]
    [TestCase("...")]
    public async Task Correct_WhenTextHasNoWords_ShouldRemoveLine(string text)
    {
        var (client, id, line) = await JoinedWithRecordingAsync($"correct-nowords-{text.Length}");
        using var _ = client;

        (await client.PostAsJsonAsync(CorrectUrl(id), new CorrectLineRequest("raw", text, line))).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await CorrectionsArrange.RowsAsync(Services, id)).Single().Kind.ShouldBe(CorrectionKind.Removed);
        (await PageAsync(client, id)).Segments.Select(s => s.Index).ShouldBe([1, 2]);
    }

    [Test]
    public async Task Correct_WhenTextIsUnchanged_ShouldWriteNoRow()
    {
        var (client, id, line) = await JoinedWithRecordingAsync("correct-same");
        using var _ = client;

        var response = await client.PostAsJsonAsync(CorrectUrl(id), new CorrectLineRequest("raw", $"  {line.Replace(" ", "  ", StringComparison.Ordinal)} ", line));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await CorrectionsArrange.RowsAsync(Services, id)).ShouldBeEmpty();
        (await CorrectionsArrange.RawAsync(Services, id, 0)).ShouldBe(line);
    }

    [Test]
    public async Task Correct_ShouldUpdateWordCountAndSearch()
    {
        var (client, id, line) = await JoinedWithRecordingAsync("correct-search");
        using var _ = client;
        var token = $"zebra{Guid.NewGuid():N}";
        var before = (await PageAsync(client, id)).Words;

        (await client.PostAsJsonAsync(CorrectUrl(id), new CorrectLineRequest("raw", line.Replace("roadmap", $"{token} plan", StringComparison.Ordinal), line))).EnsureSuccessStatusCode();

        (await PageAsync(client, id)).Words.ShouldBe(before + 1);
        var userId = await CorrectionsArrange.ReadAsync(Services, db => db.Recordings.AsNoTracking().Where(r => r.Id == id).Select(r => r.UserId).SingleAsync());
        using var scope = Services.CreateScope();
        (await scope.ServiceProvider.GetRequiredService<ITranscriptSearch>().SearchAsync(userId, token, null, null, null, 20)).ShouldNotBeEmpty();
    }

    [Test]
    public async Task Correct_WhenNotJoined_ShouldReturnNotJoined()
    {
        using var client = ClientFor(await TestUsers.ApprovedAsync("correct-not-joined@example.test"));
        var id = await RecordingAsync(client, withAudio: true);

        var response = await client.PostAsJsonAsync(CorrectUrl(id), CorrectionOf(LINE));

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await BodyAsync(response))["error"]!.GetValue<string>().ShouldBe("not_joined");
    }

    [Test]
    public async Task Correct_WhenRecordingHasNoAudio_ShouldReturnNoAudio()
    {
        var (client, _, _) = await JoinedWithRecordingAsync("correct-no-audio");
        using var _ = client;
        var silent = await RecordingAsync(client, withAudio: false);

        var response = await client.PostAsJsonAsync(CorrectUrl(silent), CorrectionOf(LINE));

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await BodyAsync(response))["error"]!.GetValue<string>().ShouldBe("no_audio");
    }

    [Test]
    public async Task Correct_WhenViewIsUnknown_ShouldReturn400()
    {
        var (client, id, line) = await JoinedWithRecordingAsync("correct-bad-view");
        using var _ = client;

        (await client.PostAsJsonAsync(CorrectUrl(id), new CorrectLineRequest("both", "x y", line))).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task RecordingPage_WhenJoinedOwnerWithAudio_ShouldSayCanCorrect()
    {
        var (owner, id, _) = await JoinedWithRecordingAsync("correct-page");
        using var _ = owner;
        var viewerEmail = "correct-page-viewer@example.test";
        using var viewer = ClientFor(await TestUsers.ApprovedAsync(viewerEmail));
        (await ShareAsync(owner, id, await UserIdOfAsync(owner, viewerEmail))).EnsureSuccessStatusCode();
        await RecordingAsync(viewer, withAudio: true);
        (await viewer.PutAsJsonAsync("/api/settings/improve-transcription", new SetImproveTranscriptionRequest(true))).EnsureSuccessStatusCode();

        var ownerPage = await PageAsync(owner, id);
        var viewerPage = await PageAsync(viewer, id);

        ownerPage.CanCorrect.ShouldBeTrue();
        ownerPage.CorrectWaitLabel.ShouldBeNull();
        viewerPage.CanCorrect.ShouldBeFalse();
    }

    [Test]
    public async Task RecordingPage_WhenCleanupRunning_ShouldAskToWait()
    {
        var (owner, id, _) = await JoinedWithRecordingAsync("correct-page-wait");
        using var _ = owner;
        await CorrectionsArrange.CleanedAsync(Services, id, state: CleanTranscriptState.Running);

        var page = await PageAsync(owner, id);

        page.CanCorrect.ShouldBeFalse();
        page.CorrectWaitLabel.ShouldBe("Cleaning up… You can correct lines when it's done.");
    }

    [Test]
    public async Task RecordingPage_WhenNotJoined_ShouldNotSayCanCorrect()
    {
        using var client = ClientFor(await TestUsers.ApprovedAsync("correct-page-not-joined@example.test"));
        var id = await RecordingAsync(client, withAudio: true);

        var page = await PageAsync(client, id);

        page.CanCorrect.ShouldBeFalse();
        page.CorrectWaitLabel.ShouldBeNull();
    }
}
