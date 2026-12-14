using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Features.Corrections;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Tests.Corrections;

// Undoing a correction (SCR-1457): the words go back, the row is marked undone and an undo row is logged.
[TestFixture]
public class UndoCorrectionTests : CorrectionsFixture
{
    private static string CorrectUrl(Guid id, int index = 0) => $"/api/recordings/{id}/segments/{index}/correction";

    private static string UndoUrl(Guid id, Guid correctionId) => $"/api/recordings/{id}/corrections/{correctionId}/undo";

    private IServiceProvider Services => Factory.Services;

    private static async Task<JsonNode> BodyAsync(HttpResponseMessage response) => (await response.Content.ReadFromJsonAsync<JsonNode>())!;

    private static async Task<Guid> CorrectAsync(HttpClient client, Guid id, int index, string view, string from, string to, string line)
    {
        var response = await client.PostAsJsonAsync(CorrectUrl(id, index), new CorrectLineRequest(view, line.Replace(from, to, StringComparison.Ordinal), line));
        response.EnsureSuccessStatusCode();
        return (await BodyAsync(response))["correctionId"]!.GetValue<Guid>();
    }

    [Test]
    public async Task Undo_WhenSpanIsIntact_ShouldPutTheWordsBackInBothTexts()
    {
        var (client, id, line) = await JoinedWithRecordingAsync("undo-ok");
        using var _ = client;
        await CorrectionsArrange.CleanedAsync(Services, id);
        var correctionId = await CorrectAsync(client, id, 0, "raw", "let's", "let us", line);

        var response = await client.PostAsync(UndoUrl(id, correctionId), null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await BodyAsync(response);
        body["writeAs"].ShouldBeNull();
        (await CorrectionsArrange.RawAsync(Services, id, 0)).ShouldBe(line);
        (await CorrectionsArrange.CleanAsync(Services, id, 0)).ShouldBe(line);
        var rows = await CorrectionsArrange.RowsAsync(Services, id);
        rows.Count.ShouldBe(2);
        rows[0].State.ShouldBe(CorrectionState.Undone);
        rows[1].Kind.ShouldBe(CorrectionKind.Undo);
        rows[1].UndoesId.ShouldBe(rows[0].Id);
        body["correctionId"]!.GetValue<Guid>().ShouldBe(rows[1].Id);
        TranscriptHistory.Rebuild(line, [rows[1], rows[0]]).ShouldBe(line);
    }

    [Test]
    public async Task Undo_WhenSpanChanged_ShouldReturnLineChanged()
    {
        var (client, id, line) = await JoinedWithRecordingAsync("undo-changed");
        using var _ = client;
        var correctionId = await CorrectAsync(client, id, 0, "raw", "let's", "let us", line);
        await CorrectionsArrange.SetRawAsync(Services, id, 0, "Okay, we begin with the roadmap.");

        var response = await client.PostAsync(UndoUrl(id, correctionId), null);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        var body = await BodyAsync(response);
        body["error"]!.GetValue<string>().ShouldBe("line_changed");
        body["currentText"]!.GetValue<string>().ShouldBe("Okay, we begin with the roadmap.");
        (await CorrectionsArrange.RowsAsync(Services, id)).Single().State.ShouldBe(CorrectionState.Applied);
    }

    [Test]
    public async Task Undo_WhenAlreadyUndone_ShouldReturnLineChanged()
    {
        var (client, id, line) = await JoinedWithRecordingAsync("undo-twice");
        using var _ = client;
        var correctionId = await CorrectAsync(client, id, 0, "raw", "let's", "let us", line);
        (await client.PostAsync(UndoUrl(id, correctionId), null)).EnsureSuccessStatusCode();

        (await client.PostAsync(UndoUrl(id, correctionId), null)).StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }

    [Test]
    public async Task Undo_WhenOlderCorrectionUnderNewerOne_ShouldUndoItWhileItsSpanIsIntact()
    {
        var (client, id, line) = await JoinedWithRecordingAsync("undo-older");
        using var _ = client;
        var older = await CorrectAsync(client, id, 0, "raw", "let's", "let us", line);
        var afterFirst = await CorrectionsArrange.RawAsync(Services, id, 0);
        await CorrectAsync(client, id, 0, "raw", "roadmap", "plan", afterFirst);

        var response = await client.PostAsync(UndoUrl(id, older), null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var current = await CorrectionsArrange.RawAsync(Services, id, 0);
        current.ShouldBe("Okay, let's start with the plan.");
        var rows = await CorrectionsArrange.RowsAsync(Services, id);
        TranscriptHistory.Rebuild(current, rows.AsEnumerable().Reverse().ToList()).ShouldBe(line);
    }

    private async Task<(HttpClient Client, Guid Id)> ArrangedAsync(string name, string raw, string? clean)
    {
        var (client, id, _) = await JoinedWithRecordingAsync(name);
        await CorrectionsArrange.SetRawAsync(Services, id, 0, raw);
        if (clean != null)
        {
            await CorrectionsArrange.CleanedAsync(Services, id, new Dictionary<int, string> { [0] = clean });
        }

        return (client, id);
    }

    [Test]
    public async Task Undo_WhenANewerCorrectionShiftedTheLine_ShouldReturnLineChangedAndTouchNothing()
    {
        var (client, id) = await ArrangedAsync("undo-shifted", "we met kate um today", "we met kate um today");
        using var _ = client;
        var deletion = await CorrectAsync(client, id, 0, "raw", " um", string.Empty, "we met kate um today");
        await CorrectAsync(client, id, 0, "raw", "we", "they", "we met kate today");
        var rawBefore = await CorrectionsArrange.RawAsync(Services, id, 0);
        var cleanBefore = await CorrectionsArrange.CleanAsync(Services, id, 0);

        var response = await client.PostAsync(UndoUrl(id, deletion), null);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await BodyAsync(response))["error"]!.GetValue<string>().ShouldBe("line_changed");
        (await CorrectionsArrange.RawAsync(Services, id, 0)).ShouldBe(rawBefore);
        (await CorrectionsArrange.CleanAsync(Services, id, 0)).ShouldBe(cleanBefore);
        (await CorrectionsArrange.RowsAsync(Services, id)).ShouldAllBe(r => r.State == CorrectionState.Applied);
    }

    [Test]
    public async Task Undo_WhenANewerCorrectionOverlapsTheSpan_ShouldReturnLineChanged()
    {
        var (client, id) = await ArrangedAsync("undo-overlap", "we met kate today", "we met kate today");
        using var _ = client;
        var older = await CorrectAsync(client, id, 0, "raw", "kate", "cate", "we met kate today");
        await CorrectAsync(client, id, 0, "raw", "cate", "cat", "we met cate today");

        (await client.PostAsync(UndoUrl(id, older), null)).StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await CorrectionsArrange.RawAsync(Services, id, 0)).ShouldBe("we met cat today");
    }

    [Test]
    public async Task Undo_WhenTheNewerCorrectionIsOnAnotherSpanAfterIt_ShouldPutBothLinesBack()
    {
        var (client, id) = await ArrangedAsync("undo-after", "we met kate um today", "we met kate um today");
        using var _ = client;
        var older = await CorrectAsync(client, id, 0, "raw", "we", "they", "we met kate um today");
        await CorrectAsync(client, id, 0, "raw", " um", string.Empty, "they met kate um today");

        var response = await client.PostAsync(UndoUrl(id, older), null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await CorrectionsArrange.RawAsync(Services, id, 0)).ShouldBe("we met kate today");
        (await CorrectionsArrange.CleanAsync(Services, id, 0)).ShouldBe("we met kate today");
    }

    [Test]
    public async Task Undo_WhenANewerCorrectionWasUndoneToo_ShouldIgnoreThePair()
    {
        var (client, id) = await ArrangedAsync("undo-pair", "we met kate um today", "we met kate um today");
        using var _ = client;
        var older = await CorrectAsync(client, id, 0, "raw", " um", string.Empty, "we met kate um today");
        var newer = await CorrectAsync(client, id, 0, "raw", "we", "they", "we met kate today");
        (await client.PostAsync(UndoUrl(id, newer), null)).EnsureSuccessStatusCode();

        (await client.PostAsync(UndoUrl(id, older), null)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await CorrectionsArrange.RawAsync(Services, id, 0)).ShouldBe("we met kate um today");
    }

    [Test]
    public async Task Undo_AfterTranscribeAgain_ShouldReturnLineChanged()
    {
        var (client, id, line) = await JoinedWithRecordingAsync("undo-new-run");
        using var _ = client;
        var correctionId = await CorrectAsync(client, id, 0, "raw", "let's", "let us", line);
        await CorrectionsArrange.ReadAsync(Services, async db =>
        {
            db.TranscriptionRuns.Add(new TranscriptionRun { Id = Guid.NewGuid(), RecordingId = id, CreatedAt = new DateTimeOffset(2099, 1, 1, 0, 0, 0, TimeSpan.Zero), Source = TranscriptionRunSource.Again });
            await db.SaveChangesAsync();
            return 0;
        });

        (await client.PostAsync(UndoUrl(id, correctionId), null)).StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await CorrectionsArrange.RowsAsync(Services, id)).Single().State.ShouldBe(CorrectionState.Applied);
    }

    [Test]
    public async Task Undo_WhenCleanEditChangedCase_ShouldPutBothLinesBackExactly()
    {
        var (client, id) = await ArrangedAsync("undo-clean-case", "so um we met kate today", "We met Kate today.");
        using var _ = client;
        var correctionId = await CorrectAsync(client, id, 0, "clean", "Kate", "Cate", "We met Kate today.");

        (await client.PostAsync(UndoUrl(id, correctionId), null)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await CorrectionsArrange.RawAsync(Services, id, 0)).ShouldBe("so um we met kate today");
        (await CorrectionsArrange.CleanAsync(Services, id, 0)).ShouldBe("We met Kate today.");
    }

    [Test]
    public async Task Undo_WhenALoneDashWasRemovedInClean_ShouldPutItBack()
    {
        var (client, id) = await ArrangedAsync("undo-dash", "I saw big cats.", "I saw - big cats.");
        using var _ = client;
        var correctionId = await CorrectAsync(client, id, 0, "clean", "- ", string.Empty, "I saw - big cats.");
        (await CorrectionsArrange.CleanAsync(Services, id, 0)).ShouldBe("I saw big cats.");

        (await client.PostAsync(UndoUrl(id, correctionId), null)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await CorrectionsArrange.CleanAsync(Services, id, 0)).ShouldBe("I saw - big cats.");
        (await CorrectionsArrange.RawAsync(Services, id, 0)).ShouldBe("I saw big cats.");
    }

    [Test]
    public async Task Undo_WhenAWordCleanupAddedWasRemovedInClean_ShouldPutItBack()
    {
        var (client, id) = await ArrangedAsync("undo-added", "I think the cat sat.", "I think now the cat sat.");
        using var _ = client;
        var correctionId = await CorrectAsync(client, id, 0, "clean", "now ", string.Empty, "I think now the cat sat.");
        (await CorrectionsArrange.CleanAsync(Services, id, 0)).ShouldBe("I think the cat sat.");

        (await client.PostAsync(UndoUrl(id, correctionId), null)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await CorrectionsArrange.CleanAsync(Services, id, 0)).ShouldBe("I think now the cat sat.");
        (await CorrectionsArrange.RawAsync(Services, id, 0)).ShouldBe("I think the cat sat.");
    }

    [Test]
    public async Task Undo_WhenNoMatchReplacedTheWholeLine_ShouldRestoreBothLines()
    {
        var (client, id, _) = await JoinedWithRecordingAsync("undo-whole");
        using var _ = client;
        var fix = new Features.Cleanup.Data.CleanSegmentFix(7, 12, Guid.NewGuid(), "dewey", "Dewey", "mine");
        await CorrectionsArrange.SetRawAsync(Services, id, 0, "we met dooey today");
        await CorrectionsArrange.CleanedAsync(Services, id, new Dictionary<int, string> { [0] = "We met Dewey today" }, [fix]);
        var correctionId = await CorrectAsync(client, id, 0, "clean", "Dewey", "Dewi", "We met Dewey today");

        (await client.PostAsync(UndoUrl(id, correctionId), null)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await CorrectionsArrange.RawAsync(Services, id, 0)).ShouldBe("we met dooey today");
        (await CorrectionsArrange.CleanAsync(Services, id, 0)).ShouldBe("We met Dewey today");
    }

    [Test]
    public async Task Undo_WhenLineRemoved_ShouldPutItBack()
    {
        var (client, id, line) = await JoinedWithRecordingAsync("undo-removed");
        using var _ = client;
        await CorrectionsArrange.CleanedAsync(Services, id);
        var times = await CorrectionsArrange.ReadAsync(Services, db => db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == id && s.Index == 0).Select(s => new { s.StartMs, s.EndMs }).SingleAsync());
        var wordsBefore = await CorrectionsArrange.ReadAsync(Services, db => db.Recordings.AsNoTracking().Where(r => r.Id == id).Select(r => r.Words).SingleAsync());
        var removal = await client.PostAsJsonAsync(CorrectUrl(id), new CorrectLineRequest("raw", string.Empty, line));
        var removedId = (await BodyAsync(removal))["correctionId"]!.GetValue<Guid>();

        var response = await client.PostAsync(UndoUrl(id, removedId), null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await CorrectionsArrange.RawAsync(Services, id, 0)).ShouldBe(line);
        (await CorrectionsArrange.CleanAsync(Services, id, 0)).ShouldBe(line);
        var restored = await CorrectionsArrange.ReadAsync(Services, db => db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == id && s.Index == 0).Select(s => new { s.StartMs, s.EndMs }).SingleAsync());
        restored.ShouldBe(times);
        (await CorrectionsArrange.ReadAsync(Services, db => db.Recordings.AsNoTracking().Where(r => r.Id == id).Select(r => r.Words).SingleAsync())).ShouldBe(wordsBefore);
        var rows = await CorrectionsArrange.RowsAsync(Services, id);
        TranscriptHistory.Rebuild(line, rows.AsEnumerable().Reverse().ToList()).ShouldBe(line);
    }

    [Test]
    public async Task Undo_WhenAnotherLineTookTheIndex_ShouldReturnLineChanged()
    {
        var (client, id, line) = await JoinedWithRecordingAsync("undo-taken");
        using var _ = client;
        var removedId = (await BodyAsync(await client.PostAsJsonAsync(CorrectUrl(id), new CorrectLineRequest("raw", string.Empty, line))))["correctionId"]!.GetValue<Guid>();
        await CorrectionsArrange.ReadAsync(Services, async db =>
        {
            db.RecordingSegments.Add(new Features.Recordings.Data.RecordingSegment { RecordingId = id, Index = 0, StartMs = 0, EndMs = 100, Text = "A new line." });
            await db.SaveChangesAsync();
            return 0;
        });

        var response = await client.PostAsync(UndoUrl(id, removedId), null);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await BodyAsync(response))["currentText"]!.GetValue<string>().ShouldBe("A new line.");
    }

    [Test]
    public async Task Undo_WhenCleanupRunning_ShouldReturnCleanupRunning()
    {
        var (client, id, line) = await JoinedWithRecordingAsync("undo-running");
        using var _ = client;
        var correctionId = await CorrectAsync(client, id, 0, "raw", "let's", "let us", line);
        await CorrectionsArrange.CleanedAsync(Services, id, state: Features.Cleanup.Data.CleanTranscriptState.Running);

        var response = await client.PostAsync(UndoUrl(id, correctionId), null);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await BodyAsync(response))["error"]!.GetValue<string>().ShouldBe("cleanup_running");
    }

    [Test]
    public async Task Undo_WhenCorrectionIsUnknown_ShouldReturn404()
    {
        var (client, id, _) = await JoinedWithRecordingAsync("undo-unknown");
        using var _ = client;

        (await client.PostAsync(UndoUrl(id, Guid.NewGuid()), null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
