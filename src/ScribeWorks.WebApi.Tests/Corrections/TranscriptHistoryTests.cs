using ScribeWorks.WebApi.Features.Corrections;
using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Tests.Corrections;

// The rule that rebuilds an earlier version of a line from the current one (C1). Pure: no host, no database.
[TestFixture]
public class TranscriptHistoryTests
{
    private static readonly Guid FirstRun = Guid.NewGuid();
    private static readonly Guid SecondRun = Guid.NewGuid();

    private static TranscriptCorrection Span(int charStart, string before, string after, CorrectionKind kind = CorrectionKind.Misheard, Guid? run = null, string? snapshot = null, CorrectionState state = CorrectionState.Applied, Guid? undoes = null)
        => new() { Id = Guid.NewGuid(), CharStart = charStart, RawBefore = before, RawAfter = after, Kind = kind, TranscriptionRunId = run ?? FirstRun, LineSnapshot = snapshot, State = state, UndoesId = undoes };

    [Test]
    public void Rebuild_WhenTwoCorrectionsOnOneLine_ShouldUndoNewestFirst()
    {
        // "we met kate in paris" -> "we met Kate in paris" -> "we met Kate in Paris".
        var first = Span(7, "kate", "Kate");
        var second = Span(15, "paris", "Paris");

        var earlier = TranscriptHistory.Rebuild("we met Kate in Paris", [second, first]);

        earlier.ShouldBe("we met kate in paris");
        TranscriptHistory.Rebuild("we met Kate in Paris", [second]).ShouldBe("we met Kate in paris");
    }

    [Test]
    public void Rebuild_WhenCorrectionsMoveLaterText_ShouldUseTheOffsetBeforeEachChange()
    {
        // "a bee see" -> "a B C" is two changes; the second starts where the first one's text now ends.
        var first = Span(2, "bee", "B");
        var second = Span(4, "see", "C");

        TranscriptHistory.Rebuild("a B C", [second, first]).ShouldBe("a bee see");
    }

    [Test]
    public void Rebuild_WhenUndoRow_ShouldReapply()
    {
        // Changed to "Kate", then undone: the line is back to "kate". Going back past the undo applies the change again.
        var change = Span(7, "kate", "Kate");
        var undo = Span(7, "Kate", "kate", CorrectionKind.Undo, undoes: change.Id);

        TranscriptHistory.Rebuild("we met kate in paris", [undo, change]).ShouldBe("we met kate in paris");

        var act = () => TranscriptHistory.Rebuild("we met kate in paris", [undo]);
        act.ShouldThrow<InvalidOperationException>();
    }

    [Test]
    public void Rebuild_WhenAnUndoneRowHasACutUndo_ShouldSkipBoth()
    {
        // "hello kate in paris" was corrected, undone, and a split then cut the undo row: nothing of the pair fits the first half.
        var change = Span(6, "kate in", "Kate in", state: CorrectionState.Undone);
        var undo = Span(6, "Kate in", "kate in", CorrectionKind.Undo, state: CorrectionState.Cut, undoes: change.Id);

        TranscriptHistory.Rebuild("hello kate", [undo, change]).ShouldBe("hello kate");
    }

    [Test]
    public void Rebuild_WhenRemoved_ShouldBringLineBack()
    {
        var removed = Span(0, "um, hello there", string.Empty, CorrectionKind.Removed);
        removed.WholeLine = true;

        TranscriptHistory.Rebuild(string.Empty, [removed]).ShouldBe("um, hello there");
    }

    [Test]
    public void Rebuild_WhenWholeLine_ShouldRestoreWholeLine()
    {
        var whole = Span(0, "the old line as heard", "A new line", CorrectionKind.Rewrite);
        whole.WholeLine = true;

        TranscriptHistory.Rebuild("A new line", [whole]).ShouldBe("the old line as heard");
    }

    [Test]
    public void Rebuild_WhenRestored_ShouldUndoTheRestore()
    {
        // Transcribe again made "we met kate in paris" again; the correction was put back as a restored row.
        var restored = Span(7, "kate", "Kate", CorrectionKind.Restored, SecondRun);

        TranscriptHistory.Rebuild("we met Kate in paris", [restored]).ShouldBe("we met kate in paris");
    }

    [Test]
    public void Rebuild_AcrossTranscribeAgain_ShouldUseLineSnapshot()
    {
        // First transcript "we met kate in paris" was corrected twice, so the snapshot taken before Transcribe again is "we met Kate in
        // Paris". Transcribe again made a new line and put the first correction back (a restored row of the second run); the second
        // correction did not come back, so it is detached.
        var first = Span(7, "kate", "Kate", run: FirstRun);
        var second = Span(15, "paris", "Paris", run: FirstRun, snapshot: "we met Kate in Paris", state: CorrectionState.Detached);
        var restored = Span(8, "kate", "Kate", CorrectionKind.Restored, SecondRun);

        var earlier = TranscriptHistory.Rebuild("we  met Kate in paris again", [restored, second, first]);

        // Past the restore the new line is "we  met kate in paris again"; the detached row's change is in the snapshot, so it is
        // undone there, and so is the first correction.
        earlier.ShouldBe("we met kate in paris");
    }

    [Test]
    public void Rebuild_WhenADetachedRowsChangeIsInTheSnapshot_ShouldUndoIt()
    {
        // The snapshot holds both changes. Skipping the detached row would leave "Paris" in the rebuilt line.
        var first = Span(7, "kate", "Kate");
        var second = Span(15, "paris", "Paris", snapshot: "we met Kate in Paris", state: CorrectionState.Detached);
        var restored = Span(7, "kate", "Kate", CorrectionKind.Restored, SecondRun);

        TranscriptHistory.Rebuild("we met Kate in paris", [restored, second, first]).ShouldBe("we met kate in paris");
    }

    [Test]
    public void Rebuild_WhenEveryRowOfTheEarlierRunIsDetached_ShouldContinueFromTheSnapshot()
    {
        // Nothing was put back, so the current line is the new transcript. The history before it is the snapshot, undone.
        var first = Span(7, "kate", "Kate");
        var second = Span(15, "paris", "Paris", snapshot: "we met Kate in Paris", state: CorrectionState.Detached);
        first.State = CorrectionState.Detached;

        TranscriptHistory.Rebuild("a brand new line", [second, first]).ShouldBe("we met kate in paris");
    }

    [Test]
    public void Rebuild_WhenACutRowIsFirst_ShouldSkipIt()
    {
        // "we met kate in paris" was cut at 11; the first half is "we met Kate". The change "kate in" -> "Kate in" crossed the cut (7 + 7 > 11),
        // so it stays with the first half and no longer fits it. The part of it before the cut stays: the split is not a row.
        var cross = Span(7, "kate in", "Kate in", state: CorrectionState.Cut);

        TranscriptHistory.Rebuild("we met Kate", [cross]).ShouldBe("we met Kate");
        (cross.CharStart + cross.RawAfter.Length).ShouldBeGreaterThan("we met Kate".Length);
    }

    [Test]
    public void Rebuild_WhenACutRowIsInTheMiddle_ShouldSkipIt()
    {
        var first = Span(0, "we", "We");
        var cross = Span(7, "kate in", "Kate in", state: CorrectionState.Cut);
        var last = Span(3, "met", "Met");

        TranscriptHistory.Rebuild("We Met Kate", [last, cross, first]).ShouldBe("we met Kate");
    }

    [Test]
    public void Rebuild_WhenACutRowCarriesTheSnapshotAfterTranscribeAgain_ShouldContinueFromTheSnapshot()
    {
        // Corrected, split across the correction (cut), then Transcribe again: the snapshot sits on the newest row, the cut one.
        var cross = Span(7, "kate in", "Kate in", state: CorrectionState.Cut, snapshot: "we met Kate");

        TranscriptHistory.Rebuild("something entirely new", [cross]).ShouldBe("we met Kate");
    }

    [Test]
    public void Rebuild_WhenADetachedRowDoesNotFit_ShouldThrow()
    {
        var detached = Span(7, "kate", "Kate", state: CorrectionState.Detached);

        var act = () => TranscriptHistory.Rebuild("short", [detached]);

        act.ShouldThrow<InvalidOperationException>();
    }

    [Test]
    public void Rebuild_WhenTheFirstRowIsAnUndoFromAnEarlierRunThatIsNotDetached_ShouldContinueFromItsSnapshot()
    {
        // Run one: kate -> Kate, undone (undo row carries the snapshot of the line at Transcribe again). The new line differs.
        var change = Span(7, "kate", "Kate");
        var undo = Span(7, "Kate", "kate", CorrectionKind.Undo, undoes: change.Id, snapshot: "we met kate in paris");

        TranscriptHistory.Rebuild("something entirely new", [undo, change]).ShouldBe("we met kate in paris");
    }

    [Test]
    public void Rebuild_WhenAnEarlierRunHasNoSnapshot_ShouldThrow()
    {
        var first = Span(7, "kate", "Kate");
        var restored = Span(7, "kate", "Kate", CorrectionKind.Restored, SecondRun);

        var act = () => TranscriptHistory.Rebuild("we met Kate in paris", [restored, first]);

        act.ShouldThrow<InvalidOperationException>();
    }

    [Test]
    public void Rebuild_WhenARowDoesNotFitTheLine_ShouldThrow()
    {
        var act = () => TranscriptHistory.Rebuild("something else", [Span(7, "kate", "Kate")]);

        act.ShouldThrow<InvalidOperationException>();
    }
}
