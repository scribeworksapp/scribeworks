using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Corrections;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Cleanup.Pipeline;

namespace ScribeWorks.WebApi.Tests.Corrections;

// Corrections survive Clean up again, Transcribe again and splitting a line (D5, D14, D20). Rows are arranged with CorrectionsSeed;
// the real runner, replace and split do the rest, and TranscriptHistory.Rebuild proves the history can still be undone backwards.
// This host keeps the clean-up worker, so each test waits for it to go idle before it reads.
[TestFixture]
public class CorrectionsSurviveTests : PipelineFixture
{
    private const string DEPLOY = "we deploy with cube control today";
    private const string DEPLOYED = "we deploy with kubectl today";

    private DateTimeOffset Past(int minutes) => Clock.GetUtcNow().AddMinutes(-100 + minutes);

    private async Task<Guid> LinesAsync(params (int Start, int End, string Text)[] lines)
    {
        await Ai.ClearTasksAsync();
        try
        {
            return await UploadAsync(Client, [.. lines.Select(l => new SegmentInput(l.Start, l.End, l.Text))]);
        }
        finally
        {
            await Ai.SetUpDefaultAsync();
        }
    }

    private static TranscriptCorrection Change(int index, int start, string before, string after, string? cleanBefore = null, string? cleanAfter = null)
        => new() { SegmentIndex = index, CharStart = start, RawBefore = before, RawAfter = after, CleanBefore = cleanBefore, CleanAfter = cleanAfter, StartMs = index * 4000L, EndMs = (index + 1) * 4000L, Kind = CorrectionKind.Misheard };

    private async Task<T> InDbAsync<T>(Func<AppDbContext, Task<T>> read)
    {
        using var scope = Factory.Services.CreateScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private Task<List<TranscriptCorrection>> RowsAsync(Guid id)
        => InDbAsync(db => db.TranscriptCorrections.AsNoTracking().Where(c => c.RecordingId == id).ToListAsync());

    private async Task<List<string>> RawAsync(Guid id)
        => await InDbAsync(db => db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == id).OrderBy(s => s.Index).Select(s => s.Text).ToListAsync());

    private async Task<string> RawLineAsync(Guid id, int index)
        => await InDbAsync(db => db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == id && s.Index == index).Select(s => s.Text).SingleAsync());

    // The history consistency check: the line as it was before its oldest change, from the stored rows (newest first, by time).
    private async Task<string> RebuiltAsync(Guid id, int index)
    {
        var rows = (await RowsAsync(id)).Where(r => r.SegmentIndex == index).OrderByDescending(r => r.At).ThenByDescending(r => r.Kind == CorrectionKind.Undo).ToList();
        return TranscriptHistory.Rebuild(await RawLineAsync(id, index), rows);
    }

    // A recording with one line corrected from heard to written, a ready clean-up of it, and a clean-up queued again.
    private async Task<Guid> CorrectedAndQueuedAsync(string heardLine, string heard, string written, string cleanLine)
    {
        var id = await LinesAsync((0, 4000, heardLine));
        await Seed.TranscriptAsync(id, CleanTranscriptState.Ready);
        await Seed.SegmentsAsync(id, new CleanSegment { Index = 0, Text = cleanLine });
        var row = Change(0, heardLine.IndexOf(heard, StringComparison.Ordinal), heard, written, heard, written);
        row.At = Past(1);
        await CorrectionsSeed.AddAsync(Factory.Services, id, row, heardLine.Replace(heard, written, StringComparison.Ordinal), cleanLine);
        await RequeueAsync(id);
        return id;
    }

    private async Task<HttpResponseMessage> TranscribeAgainAsync(Guid id, params (int Start, int End, string Text)[] lines)
    {
        var response = await Client.PutAsJsonAsync($"/api/recordings/{id}/transcript", new
        {
            phoneName = "Pixel 10",
            language = "en",
            engine = "whisper-medium",
            transcribedAt = "2026-12-06T09:40:00+07:00",
            segments = lines.Select(l => new { startMs = l.Start, endMs = l.End, text = l.Text }).ToArray(),
        });
        await Work.WhenIdleAsync();
        return response;
    }

    private Task<HttpResponseMessage> SplitAsync(Guid id, int index, int atChar)
        => Client.PostAsJsonAsync($"/api/recordings/{id}/segments/{index}/split", new { atChar, toSpeakerId = (Guid?)null });

    [Test]
    public async Task CleanupAgain_WhenCorrectedWordComesBackWrong_ShouldRestoreIt()
    {
        var id = await CorrectedAndQueuedAsync(DEPLOY, "cube control", "kubectl", "We deploy with kubectl today.");
        Engine.Script = input => new CleanupOutput([.. input.Segments.Select(s => new CleanSegmentResult(s.Index, "We deploy with cube control today.", false, false, []))], [], 0, 0, 0, 0, input.Route.Primary, false);

        await RunAsync(id);

        (await Seed.ReadSegmentsAsync(id)).Single().Text.ShouldBe("We deploy with kubectl today.");
        (await RawAsync(id)).ShouldBe([DEPLOYED]);
        var rows = await RowsAsync(id);
        rows.Count.ShouldBe(2);
        var original = rows.Single(r => r.Kind == CorrectionKind.Misheard);
        var restored = rows.Single(r => r.Kind == CorrectionKind.Restored);
        original.State.ShouldBe(CorrectionState.Applied);
        restored.State.ShouldBe(CorrectionState.Applied);
        restored.UndoesId.ShouldBe(original.Id);
        restored.TranscriptionRunId.ShouldBe(original.TranscriptionRunId);
        (restored.RawBefore, restored.RawAfter, restored.CharStart).ShouldBe(("kubectl", "kubectl", 15));
        (restored.CleanBefore, restored.CleanAfter).ShouldBe(("cube control", "kubectl"));
        restored.CleanCharStart.ShouldBe("We deploy with ".Length);
        (await RebuiltAsync(id, 0)).ShouldBe(DEPLOY);
    }

    [Test]
    public async Task CleanupAgain_WhenCorrectionCarriesThrough_ShouldLogNothing()
    {
        var id = await CorrectedAndQueuedAsync(DEPLOY, "cube control", "kubectl", "We deploy with kubectl today.");
        Engine.Script = input => new CleanupOutput([.. input.Segments.Select(s => new CleanSegmentResult(s.Index, "We now deploy with kubectl today.", false, false, []))], [], 0, 0, 0, 0, input.Route.Primary, false);

        await RunAsync(id);

        (await Seed.ReadSegmentsAsync(id)).Single().Text.ShouldBe("We now deploy with kubectl today.");
        (await RowsAsync(id)).ShouldHaveSingleItem().Kind.ShouldBe(CorrectionKind.Misheard);
        (await RebuiltAsync(id, 0)).ShouldBe(DEPLOY);
    }

    [Test]
    public async Task TranscribeAgain_ShouldSnapshotOnlyCorrectedLines()
    {
        var id = await LinesAsync((0, 4000, "first line"), (4000, 8000, DEPLOY), (8000, 12000, "third line"));
        var row = Change(1, DEPLOY.IndexOf("cube control", StringComparison.Ordinal), "cube control", "kubectl");
        row.At = Past(1);
        await CorrectionsSeed.AddAsync(Factory.Services, id, row, DEPLOYED);

        (await TranscribeAgainAsync(id, (0, 4000, "first line again"), (4000, 8000, "something else entirely"), (8000, 12000, "third line again"))).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var rows = await RowsAsync(id);
        var left = rows.ShouldHaveSingleItem();
        left.LineSnapshot.ShouldBe(DEPLOYED);
        left.State.ShouldBe(CorrectionState.Detached);
        (await RebuiltAsync(id, 1)).ShouldBe(DEPLOY);
    }

    [Test]
    public async Task TranscribeAgain_WhenSameWrongWordsAtSameTime_ShouldRestoreCorrection()
    {
        var id = await LinesAsync((0, 4000, DEPLOY), (4000, 8000, "then we rest"));
        var row = Change(0, DEPLOY.IndexOf("cube control", StringComparison.Ordinal), "cube control", "kubectl", "cube control", "kubectl");
        row.At = Past(1);
        await CorrectionsSeed.AddAsync(Factory.Services, id, row, DEPLOYED);

        // The new lines are cut a little differently: the corrected words are on the first new line, half a second later.
        (await TranscribeAgainAsync(id, (500, 4500, "so we deploy with cube control now"), (4500, 8000, "then we rest"))).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await RawAsync(id)).ShouldBe(["so we deploy with kubectl now", "then we rest"]);
        var rows = await RowsAsync(id);
        rows.Count.ShouldBe(2);
        var old = rows.Single(r => r.Kind == CorrectionKind.Misheard);
        var restored = rows.Single(r => r.Kind == CorrectionKind.Restored);
        old.State.ShouldBe(CorrectionState.Detached);
        restored.State.ShouldBe(CorrectionState.Applied);
        restored.UndoesId.ShouldBe(old.Id);
        restored.TranscriptionRunId.ShouldNotBe(old.TranscriptionRunId);
        (restored.SegmentIndex, restored.CharStart, restored.RawBefore, restored.RawAfter).ShouldBe((0, 18, "cube control", "kubectl"));
        (restored.StartMs, restored.EndMs).ShouldBe((500, 4500));
        (restored.CleanBefore, restored.CleanAfter).ShouldBe(("cube control", "kubectl"));
        (await InDbAsync(db => db.Recordings.AsNoTracking().Where(r => r.Id == id).Select(r => r.Words).SingleAsync())).ShouldBe(9);
        (await RebuiltAsync(id, 0)).ShouldBe(DEPLOY);
    }

    [Test]
    public async Task TranscribeAgain_WhenWordsDiffer_ShouldDetach()
    {
        var id = await LinesAsync((0, 4000, DEPLOY));
        var row = Change(0, DEPLOY.IndexOf("cube control", StringComparison.Ordinal), "cube control", "kubectl");
        row.At = Past(1);
        await CorrectionsSeed.AddAsync(Factory.Services, id, row, DEPLOYED);

        await TranscribeAgainAsync(id, (0, 4000, "we deploy with cube controls today"));

        (await RawAsync(id)).ShouldBe(["we deploy with cube controls today"]);
        (await RowsAsync(id)).ShouldHaveSingleItem().State.ShouldBe(CorrectionState.Detached);
        (await RebuiltAsync(id, 0)).ShouldBe(DEPLOY);
    }

    [Test]
    public async Task TranscribeAgain_WhenWordsTurnUpAtAnotherTime_ShouldDetach()
    {
        var id = await LinesAsync((0, 4000, DEPLOY), (30_000, 34_000, "later"));
        var row = Change(0, DEPLOY.IndexOf("cube control", StringComparison.Ordinal), "cube control", "kubectl");
        row.At = Past(1);
        await CorrectionsSeed.AddAsync(Factory.Services, id, row, DEPLOYED);

        await TranscribeAgainAsync(id, (0, 4000, "hello"), (30_000, 34_000, "now we deploy with cube control"));

        (await RawAsync(id)).ShouldBe(["hello", "now we deploy with cube control"]);
        (await RowsAsync(id)).ShouldHaveSingleItem().State.ShouldBe(CorrectionState.Detached);
    }

    [Test]
    public async Task Split_ShouldMoveCorrectionToTheSecondHalfAtNewIndex()
    {
        const string line = "we met kate in paris and then we left for rome";
        var id = await LinesAsync((0, 8000, line), (8000, 12000, "second line"));
        var kate = Change(0, 7, "kate", "Kate");
        kate.At = Past(1);
        await CorrectionsSeed.AddAsync(Factory.Services, id, kate, line.Replace("kate", "Kate", StringComparison.Ordinal));
        var rome = Change(0, line.IndexOf("rome", StringComparison.Ordinal), "rome", "Rome");
        rome.At = Past(2);
        await CorrectionsSeed.AddAsync(Factory.Services, id, rome, "we met Kate in paris and then we left for Rome");

        var at = line.IndexOf("then", StringComparison.Ordinal);
        (await SplitAsync(id, 0, at)).StatusCode.ShouldBe(HttpStatusCode.OK);

        var rows = await RowsAsync(id);
        var movedKate = rows.Single(r => r.Id == kate.Id);
        var movedRome = rows.Single(r => r.Id == rome.Id);
        (movedKate.SegmentIndex, movedKate.CharStart, movedKate.State).ShouldBe((0, 7, CorrectionState.Applied));
        (movedRome.SegmentIndex, movedRome.CharStart, movedRome.State).ShouldBe((2, line.IndexOf("rome", StringComparison.Ordinal) - at, CorrectionState.Applied));
        (await RawAsync(id)).Count.ShouldBe(3);
        (await RebuiltAsync(id, 0)).ShouldBe("we met kate in paris and");
        (await RebuiltAsync(id, 2)).ShouldBe("then we left for rome");
    }

    [Test]
    public async Task Split_WhenSpanCrossesCut_ShouldDetach()
    {
        const string line = "kate lives in new york and works";
        var id = await LinesAsync((0, 8000, line));
        var kate = Change(0, 0, "kate", "Kate");
        kate.At = Past(1);
        await CorrectionsSeed.AddAsync(Factory.Services, id, kate, "Kate lives in new york and works");
        var york = Change(0, "Kate lives in ".Length, "new york", "New York");
        york.At = Past(2);
        await CorrectionsSeed.AddAsync(Factory.Services, id, york, "Kate lives in New York and works");

        (await SplitAsync(id, 0, "Kate lives in New ".Length)).StatusCode.ShouldBe(HttpStatusCode.OK);

        // D36: the crossing row is cut, not detached, and stays with the first half; the older row before it is untouched.
        var rows = await RowsAsync(id);
        var crossing = rows.Single(r => r.Id == york.Id);
        (crossing.State, crossing.SegmentIndex, crossing.CharStart).ShouldBe((CorrectionState.Cut, 0, "Kate lives in ".Length));
        (rows.Single(r => r.Id == kate.Id).State, rows.Single(r => r.Id == kate.Id).SegmentIndex).ShouldBe((CorrectionState.Applied, 0));
        (await RawAsync(id)).ShouldBe(["Kate lives in New", "York and works"]);

        // The part of the cut correction before the cut stays, so the first half does not rebuild to the whole original line.
        (await RebuiltAsync(id, 0)).ShouldBe("kate lives in New");
        (await RebuiltAsync(id, 1)).ShouldBe("York and works");
    }

    [Test]
    public async Task Split_WhenAnOlderCorrectionLiesPastACutOne_ShouldMoveIt()
    {
        const string line = "we work in new york and kate works";
        var id = await LinesAsync((0, 8000, line));
        var kate = Change(0, line.IndexOf("kate", StringComparison.Ordinal), "kate", "Kate");
        kate.At = Past(1);
        await CorrectionsSeed.AddAsync(Factory.Services, id, kate, "we work in new york and Kate works");
        var york = Change(0, "we work in ".Length, "new york", "New York");
        york.At = Past(2);
        await CorrectionsSeed.AddAsync(Factory.Services, id, york, "we work in New York and Kate works");

        await SplitAsync(id, 0, "we work in New ".Length);

        var rows = await RowsAsync(id);
        var moved = rows.Single(r => r.Id == kate.Id);
        (moved.SegmentIndex, moved.CharStart, moved.State).ShouldBe((1, 9, CorrectionState.Applied));
        rows.Single(r => r.Id == york.Id).State.ShouldBe(CorrectionState.Cut);
        (await RawAsync(id)).ShouldBe(["we work in New", "York and Kate works"]);
        (await RebuiltAsync(id, 0)).ShouldBe("we work in New");
        (await RebuiltAsync(id, 1)).ShouldBe("York and kate works");
    }

    [Test]
    public async Task Split_WhenAnOlderCorrectionLiesUnderACutOne_ShouldCutIt()
    {
        const string line = "we visit new york today";
        var id = await LinesAsync((0, 8000, line));
        var inner = Change(0, 9, "new", "New");
        inner.At = Past(1);
        await CorrectionsSeed.AddAsync(Factory.Services, id, inner, "we visit New york today");
        var outer = Change(0, 9, "New york", "New York");
        outer.At = Past(2);
        await CorrectionsSeed.AddAsync(Factory.Services, id, outer, "we visit New York today");

        await SplitAsync(id, 0, "we visit New ".Length);

        var rows = await RowsAsync(id);
        rows.Select(r => (r.State, r.SegmentIndex)).ShouldAllBe(r => r.State == CorrectionState.Cut && r.SegmentIndex == 0);
        (await RebuiltAsync(id, 0)).ShouldBe("we visit New");
        (await RebuiltAsync(id, 1)).ShouldBe("York today");
    }

    [Test]
    public async Task Split_ShouldMoveTheCleanPositionAlongAndKeepUndoWorking()
    {
        const string line = "we met kate in paris and then we left for rome";
        var id = await LinesAsync((0, 8000, line));
        await Seed.TranscriptAsync(id, CleanTranscriptState.Ready);
        await Seed.SegmentsAsync(id, new CleanSegment { Index = 0, Text = "We met kate in Paris and then we left for rome." });
        var kate = Change(0, 7, "kate", "Kate", "kate", "Kate");
        kate.At = Past(1);
        kate.CleanCharStart = 7;
        await CorrectionsSeed.AddAsync(Factory.Services, id, kate, line.Replace("kate", "Kate", StringComparison.Ordinal), "We met Kate in Paris and then we left for rome.");
        var rome = Change(0, line.IndexOf("rome", StringComparison.Ordinal), "rome", "Rome", "rome", "Rome");
        rome.At = Past(2);
        rome.CleanCharStart = "We met Kate in Paris and then we left for ".Length;
        await CorrectionsSeed.AddAsync(Factory.Services, id, rome, "we met Kate in paris and then we left for Rome", "We met Kate in Paris and then we left for Rome.");

        (await SplitAsync(id, 0, line.IndexOf("then", StringComparison.Ordinal))).StatusCode.ShouldBe(HttpStatusCode.OK);

        var rows = await RowsAsync(id);
        var cleans = await Seed.ReadSegmentsAsync(id);
        cleans.Single(c => c.Index == 1).Text.ShouldBe("then we left for Rome.");
        rows.Single(r => r.Id == kate.Id).CleanCharStart.ShouldBe(7);
        rows.Single(r => r.Id == rome.Id).CleanCharStart.ShouldBe("then we left for ".Length);

        // The real undo works on the moved row: both texts of the new line go back.
        (await Client.PostAsync($"/api/recordings/{id}/corrections/{rome.Id}/undo", null)).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await RawLineAsync(id, 1)).ShouldBe("then we left for rome");
        (await Seed.ReadSegmentsAsync(id)).Single(c => c.Index == 1).Text.ShouldBe("then we left for rome.");
        (await RebuiltAsync(id, 1)).ShouldBe("then we left for rome");
    }

    [Test]
    public async Task Split_WhenAnUndoneCorrectionIsCrossed_ShouldKeepItUndoneAndCutItsUndo()
    {
        const string line = "hello there kate in paris";
        var id = await LinesAsync((0, 8000, line));
        var change = Change(0, 12, "kate in", "Kate in");
        change.At = Past(1);
        change.State = CorrectionState.Undone;
        await CorrectionsSeed.AddAsync(Factory.Services, id, change, "hello there Kate in paris");
        var undo = Change(0, 12, "Kate in", "kate in");
        undo.At = Past(2);
        undo.Kind = CorrectionKind.Undo;
        undo.UndoesId = change.Id;
        await CorrectionsSeed.AddAsync(Factory.Services, id, undo, line);

        // The admin page counts neither the undone correction nor the undo, so a split through the pair leaves its total as it was
        // (other tests leave their own rows in this database, so the total is compared before and after).
        await CorrectionsSeed.JoinAsync(Factory.Services, ADMIN_EMAIL);
        var before = (await Client.GetFromJsonAsync<CorrectionsPageView>("/api/admin/corrections?days=90"))!.Totals.Total;

        await SplitAsync(id, 0, "hello there kate ".Length);

        var rows = await RowsAsync(id);
        rows.Single(r => r.Id == change.Id).State.ShouldBe(CorrectionState.Undone);
        rows.Single(r => r.Id == undo.Id).State.ShouldBe(CorrectionState.Cut);
        (await RawAsync(id)).ShouldBe(["hello there kate", "in paris"]);
        (await RebuiltAsync(id, 0)).ShouldBe("hello there kate");
        (await Client.GetFromJsonAsync<CorrectionsPageView>("/api/admin/corrections?days=90"))!.Totals.Total.ShouldBe(before);
        (await RebuiltAsync(id, 1)).ShouldBe("in paris");
    }

    [Test]
    public async Task Split_WhenTheChangeEndsInTheTrimmedSpaces_ShouldCutItSoTheRebuildFits()
    {
        const string line = "we met kate today";
        var id = await LinesAsync((0, 8000, line));
        var inserted = Change(0, 7, string.Empty, "really ");
        inserted.At = Past(1);
        await CorrectionsSeed.AddAsync(Factory.Services, id, inserted, "we met really kate today");

        await SplitAsync(id, 0, "we met really ".Length);

        (await RowsAsync(id)).ShouldHaveSingleItem().State.ShouldBe(CorrectionState.Cut);
        (await RawAsync(id)).ShouldBe(["we met really", "kate today"]);
        (await RebuiltAsync(id, 0)).ShouldBe("we met really");
    }

    [Test]
    public async Task Split_WhenTheLineAtTheNextIndexWasRemoved_ShouldNotReuseItsIndex()
    {
        var id = await LinesAsync((0, 4000, "alpha beta"), (4000, 8000, "gone line"));
        var removed = Change(1, 0, "gone line", string.Empty);
        removed.Kind = CorrectionKind.Removed;
        removed.WholeLine = true;
        removed.At = Past(1);
        await CorrectionsSeed.AddAsync(Factory.Services, id, removed, "gone line");
        await InDbAsync(async db =>
        {
            db.RecordingSegments.Remove(await db.RecordingSegments.SingleAsync(s => s.RecordingId == id && s.Index == 1));
            return await db.SaveChangesAsync();
        });

        await SplitAsync(id, 0, "alpha ".Length);

        (await InDbAsync(db => db.RecordingSegments.Where(s => s.RecordingId == id).OrderBy(s => s.Index).Select(s => s.Index).ToListAsync())).ShouldBe([0, 2]);
        (await RowsAsync(id)).Single().SegmentIndex.ShouldBe(1);
        TranscriptHistory.Rebuild(string.Empty, await RowsAsync(id)).ShouldBe("gone line");
    }

    [Test]
    public async Task Split_WhenAnEarlierRunHadHistoryAtTheNextIndex_ShouldNotReuseIt()
    {
        var id = await LinesAsync((0, 4000, "alpha beta"), (4000, 8000, "second line"), (8000, 12000, "third zulu"));
        var row = Change(2, 6, "zulu", "Zulu");
        row.At = Past(1);
        await CorrectionsSeed.AddAsync(Factory.Services, id, row, "third Zulu");
        await TranscribeAgainAsync(id, (0, 4000, "alpha beta"), (4000, 8000, "second line"));

        await SplitAsync(id, 0, "alpha ".Length);

        (await InDbAsync(db => db.RecordingSegments.Where(s => s.RecordingId == id).OrderBy(s => s.Index).Select(s => s.Index).ToListAsync())).ShouldBe([0, 1, 3]);
        (await RebuiltAsync(id, 3)).ShouldBe("beta");
    }

    [Test]
    public async Task TranscribeAgain_WhenTheRightWordAlsoStandsElsewhereInTheLine_ShouldNotRestoreIt()
    {
        var id = await LinesAsync((0, 4000, "meet me at there office over there"));
        var row = Change(0, 11, "there", "their");
        row.At = Past(1);
        await CorrectionsSeed.AddAsync(Factory.Services, id, row, "meet me at their office over there");

        // The new model got the word right on its own.
        await TranscribeAgainAsync(id, (0, 4000, "meet me at their office over there"));

        (await RawAsync(id)).ShouldBe(["meet me at their office over there"]);
        (await RowsAsync(id)).ShouldHaveSingleItem().State.ShouldBe(CorrectionState.Detached);
    }

    [Test]
    public async Task TranscribeAgain_WhenTheNewLineJoinsLines_ShouldNotOverwriteARightWordInTheNeighbour()
    {
        var id = await LinesAsync((0, 4000, "meet me at there office"), (4000, 8000, "and wait over there"));
        var row = Change(0, 11, "there", "their");
        row.At = Past(1);
        await CorrectionsSeed.AddAsync(Factory.Services, id, row, "meet me at their office");

        await TranscribeAgainAsync(id, (0, 8000, "meet me at their office and wait over there"));

        (await RawAsync(id)).ShouldBe(["meet me at their office and wait over there"]);
        (await RowsAsync(id)).ShouldHaveSingleItem().State.ShouldBe(CorrectionState.Detached);
        (await RebuiltAsync(id, 0)).ShouldBe("meet me at there office");
    }

    [Test]
    public async Task TranscribeAgain_WhenTheWrongWordsStandTwice_ShouldPutBackTheOneNearestTheTime()
    {
        var id = await LinesAsync((0, 8000, "there is a fire over there"));
        var row = Change(0, 21, "there", "their");
        row.EndMs = 8000;
        row.At = Past(1);
        await CorrectionsSeed.AddAsync(Factory.Services, id, row, "there is a fire over their");

        await TranscribeAgainAsync(id, (0, 8000, "there is a fire over there and then"));

        (await RawAsync(id)).ShouldBe(["there is a fire over their and then"]);
    }

    [Test]
    public async Task CleanupAgain_WhenOnlyAPartRuns_ShouldLeaveACorrectionOutsideThePartAlone()
    {
        var id = await LinesAsync((0, 4000, DEPLOY), (4000, 8000, DEPLOY));
        await Seed.TranscriptAsync(id, CleanTranscriptState.Ready);
        await Seed.SegmentsAsync(id, new CleanSegment { Index = 0, Text = "We deploy with cube control today." }, new CleanSegment { Index = 1, Text = "We deploy with cube control today." });
        foreach (var index in new[] { 0, 1 })
        {
            var row = Change(index, "we deploy with ".Length, "cube control", "kubectl", "cube control", "kubectl");
            row.At = Past(index + 1);
            await CorrectionsSeed.AddAsync(Factory.Services, id, row, DEPLOYED);
        }

        // Both clean lines have the wrong words again; the part covers only line 1.
        using (var scope = Factory.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<ICorrectionsAfterCleanup>().ApplyAsync(id, 1, 1);
        }

        var rows = await RowsAsync(id);
        rows.Count(r => r.Kind == CorrectionKind.Restored).ShouldBe(1);
        rows.Single(r => r.Kind == CorrectionKind.Restored).SegmentIndex.ShouldBe(1);
        var clean = (await Seed.ReadSegmentsAsync(id)).OrderBy(c => c.Index).Select(c => c.Text).ToList();
        clean.ShouldBe(["We deploy with cube control today.", "We deploy with kubectl today."]);
    }

    [Test]
    public async Task CleanupAgain_WhenTheRightWordIsElsewhereInTheLine_ShouldNotRestoreIt()
    {
        var id = await LinesAsync((0, 4000, "meet me at there office over there"));
        await Seed.TranscriptAsync(id, CleanTranscriptState.Ready);
        await Seed.SegmentsAsync(id, new CleanSegment { Index = 0, Text = "Meet me at there office over there." });
        var row = Change(0, 11, "there", "their", "there", "their");
        row.At = Past(1);
        await CorrectionsSeed.AddAsync(Factory.Services, id, row, "meet me at their office over there", "Meet me at their office over there.");
        await RequeueAsync(id);
        Engine.Script = input => new CleanupOutput([.. input.Segments.Select(s => new CleanSegmentResult(s.Index, "Meet me at the office over there.", false, false, []))], [], 0, 0, 0, 0, input.Route.Primary, false);

        await RunAsync(id);

        (await Seed.ReadSegmentsAsync(id)).Single().Text.ShouldBe("Meet me at the office over there.");
        (await RowsAsync(id)).ShouldHaveSingleItem().Kind.ShouldBe(CorrectionKind.Misheard);
    }

    [Test]
    public async Task Split_WhenACorrectionWasUndone_ShouldMoveTheUndoWithItsTarget()
    {
        const string line = "hello there kate here";
        var id = await LinesAsync((0, 8000, line));
        var change = Change(0, 12, "kate", "Kate");
        change.At = Past(1);
        change.State = CorrectionState.Undone;
        await CorrectionsSeed.AddAsync(Factory.Services, id, change, "hello there Kate here");
        var undo = Change(0, 12, "Kate", "kate");
        undo.At = Past(2);
        undo.Kind = CorrectionKind.Undo;
        undo.UndoesId = change.Id;
        await CorrectionsSeed.AddAsync(Factory.Services, id, undo, line);

        await SplitAsync(id, 0, "hello ".Length);

        var rows = await RowsAsync(id);
        rows.Select(r => (r.SegmentIndex, r.CharStart, r.State)).ShouldBe([(1, 6, CorrectionState.Undone), (1, 6, CorrectionState.Applied)], ignoreOrder: true);
        (await RebuiltAsync(id, 1)).ShouldBe("there kate here");
        (await RebuiltAsync(id, 0)).ShouldBe("hello");
    }

    [Test]
    public async Task History_WhenUndoneBackwards_ShouldRebuildTheOriginalLine()
    {
        // One correction, put back after Clean up again, then put back again by Transcribe again: the history still goes back to the
        // line as it was heard.
        const string heard = "we met kate in paris";
        var id = await LinesAsync((0, 4000, heard));
        await Seed.TranscriptAsync(id, CleanTranscriptState.Ready);
        await Seed.SegmentsAsync(id, new CleanSegment { Index = 0, Text = "We met Kate in Paris." });
        var row = Change(0, 7, "kate", "Kate", "kate", "Kate");
        row.At = Past(1);
        await CorrectionsSeed.AddAsync(Factory.Services, id, row, "we met Kate in paris", "We met Kate in Paris.");
        await RequeueAsync(id);
        Engine.Script = input => new CleanupOutput([.. input.Segments.Select(s => new CleanSegmentResult(s.Index, "We met kate in Paris.", false, false, []))], [], 0, 0, 0, 0, input.Route.Primary, false);
        await RunAsync(id);
        (await RowsAsync(id)).Count.ShouldBe(2);
        (await RebuiltAsync(id, 0)).ShouldBe(heard);

        Engine.Script = null;

        await TranscribeAgainAsync(id, (0, 4000, "we met kate in paris"));

        (await RawAsync(id)).ShouldBe(["we met Kate in paris"]);
        var rows = await RowsAsync(id);
        rows.Count(r => r.State == CorrectionState.Detached).ShouldBe(2);
        rows.Single(r => r.Kind == CorrectionKind.Restored && r.State == CorrectionState.Applied).TranscriptionRunId.ShouldNotBe(rows.Single(r => r.Kind == CorrectionKind.Misheard).TranscriptionRunId);
        (await RebuiltAsync(id, 0)).ShouldBe(heard);
    }
}
