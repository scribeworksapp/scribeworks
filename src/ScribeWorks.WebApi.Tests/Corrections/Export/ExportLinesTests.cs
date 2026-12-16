using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Corrections.Export;

namespace ScribeWorks.WebApi.Tests.Corrections.Export;

// The rule behind "Which lines go in" (C5), one test for each of its worked cases. Line 3 of one recording, current run R2.
[TestFixture]
public class ExportLinesTests
{
    private const string KUBECTL = "we use kubectl daily";
    private const string CUBE = "we use cube control daily";
    private static readonly DateTimeOffset Cutoff = new(2026, 12, 1, 0, 0, 0, TimeSpan.Zero);
    private static readonly Guid R1 = Guid.Parse("00000000-0000-0000-0000-0000000000a1");
    private static readonly Guid R2 = Guid.Parse("00000000-0000-0000-0000-0000000000a2");
    private static readonly Guid R3 = Guid.Parse("00000000-0000-0000-0000-0000000000a3");

    private static int _seq;

    private static TranscriptCorrection Row(CorrectionKind kind, string before, string after, int charStart, int day, Guid? run = null, CorrectionState state = CorrectionState.Applied, Guid? undoes = null)
        => new()
        {
            Id = Guid.Parse($"10000000-0000-0000-0000-{Interlocked.Increment(ref _seq):000000000000}"),
            SegmentIndex = 3,
            Kind = kind,
            RawBefore = before,
            RawAfter = after,
            CharStart = charStart,
            At = Cutoff.AddDays(day),
            TranscriptionRunId = run ?? R2,
            State = state,
            UndoesId = undoes,
            StartMs = 1000,
            EndMs = 3000,
        };

    private static TranscriptCorrection Misheard(int day = 5, Guid? run = null, CorrectionState state = CorrectionState.Applied)
        => Row(CorrectionKind.Misheard, "cube control", "kubectl", 7, day, run, state);

    private static TranscriptCorrection UndoOf(TranscriptCorrection target, int day = 6)
        => Row(CorrectionKind.Undo, target.RawBefore, target.RawAfter, target.CharStart, day, target.TranscriptionRunId, undoes: target.Id);

    private static ExportLineResult Build(string? raw, params TranscriptCorrection[] rows)
        => ExportLines.Build(new ExportLineInput(3, raw, 1000, 3000, null, "en", "th", rows, rows.Length > 0 && rows.Any(r => r.TranscriptionRunId == R3) ? R3 : R2, Cutoff));

    // How the rule answered: "in: text | heard | kinds", "out", or "left: reason".
    private static string Shape(ExportLineResult result)
    {
        if (result.Line is { } line)
        {
            return $"in: {line.Text} | {line.HeardText} | {string.Join(",", line.Changes.Select(c => c.Kind))}";
        }

        return result.LeftOut is { } reason ? $"left: {reason}" : "out";
    }

    [Test]
    public void Build_WhenOneMisheardRow_ShouldGoInWithTheHeardText()
    {
        var result = Build(KUBECTL, Misheard());

        Shape(result).ShouldBe($"in: {KUBECTL} | {CUBE} | misheard");
        result.Line!.Changes[0].Before.ShouldBe("cube control");
        result.Line.Changes[0].After.ShouldBe("kubectl");
        result.Line.Language.ShouldBe("en");
        result.Line.StartMs.ShouldBe(1000);
    }

    [Test]
    public void Build_WhenTheRowWasUndone_ShouldLeaveTheLineOut()
    {
        var row = Misheard(state: CorrectionState.Undone);

        Shape(Build(CUBE, row, UndoOf(row))).ShouldBe("out");
    }

    [Test]
    public void Build_WhenOnlyFormatting_ShouldLeaveTheLineOut()
    {
        Shape(Build("let's go", Row(CorrectionKind.Formatting, "lets", "let's", 0, 5))).ShouldBe("out");
    }

    [Test]
    public void Build_WhenFormattingFollowsAMisheard_ShouldListBothChanges()
    {
        Shape(Build("we use kubectl daily.", Misheard(), Row(CorrectionKind.Formatting, "daily", "daily.", 15, 6))).ShouldBe($"in: we use kubectl daily. | {CUBE} | misheard,formatting");
    }

    [Test]
    public void Build_WhenARewriteIsApplied_ShouldLeaveTheLineOut()
    {
        Shape(Build("anything at all", Misheard(), Row(CorrectionKind.Rewrite, KUBECTL, "anything at all", 0, 6))).ShouldBe("out");
    }

    [Test]
    public void Build_WhenTheLineWasRemoved_ShouldGoInWithEmptyTextAndTheRemovalTimes()
    {
        var removal = Row(CorrectionKind.Removed, "Thanks for watching!", "", 0, 5);
        removal.StartMs = 9000;
        removal.EndMs = 12_000;

        var result = ExportLines.Build(new ExportLineInput(3, null, 0, 0, null, null, "th", [removal], R2, Cutoff));

        Shape(result).ShouldBe("in:  | Thanks for watching! | removed");
        result.Line!.StartMs.ShouldBe(9000);
        result.Line.EndMs.ShouldBe(12_000);
        result.Line.CleanText.ShouldBeNull();
        result.Line.Language.ShouldBe("th");
    }

    [Test]
    public void Build_WhenARemovalWasUndone_ShouldLeaveTheLineOut()
    {
        var removal = Row(CorrectionKind.Removed, "Thanks for watching!", "", 0, 5, state: CorrectionState.Undone);

        Shape(Build("Thanks for watching!", removal, UndoOf(removal))).ShouldBe("out");
    }

    [Test]
    public void Build_WhenAMisheardRowWasCut_ShouldLeaveItOutAsSplitCut()
    {
        Build(KUBECTL, Misheard(state: CorrectionState.Cut), Row(CorrectionKind.Formatting, "daily", "daily.", 15, 6)).LeftOut.ShouldBe(ExportLines.SPLIT_CUT);
        Build(KUBECTL, Misheard(state: CorrectionState.Cut)).LeftOut.ShouldBe(ExportLines.SPLIT_CUT);
    }

    [Test]
    public void Build_WhenARestoreFollowsAnOlderRun_ShouldTakeTheKindOfItsTarget()
    {
        var old = Misheard(run: R1, state: CorrectionState.Detached);
        var restored = Row(CorrectionKind.Restored, "cube control", "kubectl", 7, 8, undoes: old.Id);

        var result = Build(KUBECTL, old, restored);

        Shape(result).ShouldBe($"in: {KUBECTL} | {CUBE} | misheard");
    }

    [Test]
    public void Build_WhenOnlyAnOlderRunHasRows_ShouldLeaveTheLineOut()
    {
        Shape(Build(CUBE, Misheard(run: R1, state: CorrectionState.Detached))).ShouldBe("out");
    }

    [Test]
    public void Build_WhenOnlyTheCleanTextChanged_ShouldGoInWithTheCleanSpan()
    {
        var cleanup = Row(CorrectionKind.Cleanup, "kubectl", "kubectl", 7, 5);
        cleanup.CleanBefore = "cube control";
        cleanup.CleanAfter = "kubectl";

        var result = Build(KUBECTL, cleanup);

        Shape(result).ShouldBe($"in: {KUBECTL} | {KUBECTL} | cleanup");
        result.Line!.Changes[0].CleanBefore.ShouldBe("cube control");
        result.Line.Changes[0].CleanAfter.ShouldBe("kubectl");
    }

    [Test]
    public void Build_WhenTheOnlyRowIsBeforeThePeriod_ShouldLeaveTheLineOut()
    {
        Shape(Build(KUBECTL, Misheard(day: -3))).ShouldBe("out");
    }

    [Test]
    public void Build_WhenTheSpanDoesNotFitTheLine_ShouldLeaveItOutAsHistoryInconsistent()
    {
        Build("something else entirely", Misheard()).LeftOut.ShouldBe(ExportLines.HISTORY_INCONSISTENT);
    }

    [Test]
    public void Build_WhenAWordWasChangedAndChangedBack_ShouldLeaveTheLineOut()
    {
        Shape(Build("we use a daily", Row(CorrectionKind.Misheard, "a", "b", 7, 5), Row(CorrectionKind.Misheard, "b", "a", 7, 6))).ShouldBe("out");
    }

    [Test]
    public void Build_WhenCleanUpAgainRestoredARowOfTheSameRun_ShouldFoldTheRestoreIntoIt()
    {
        var row = Misheard();
        var restored = Row(CorrectionKind.Restored, "kubectl", "kubectl", 7, 7, undoes: row.Id);
        restored.CleanBefore = "cube control";
        restored.CleanAfter = "kubectl";

        Shape(Build(KUBECTL, row, restored)).ShouldBe($"in: {KUBECTL} | {CUBE} | misheard");
    }

    [Test]
    public void Build_WhenRestoresChainAcrossTwoRuns_ShouldFollowTheKindDownTheChain()
    {
        var first = Misheard(run: R1, state: CorrectionState.Detached);
        var second = Row(CorrectionKind.Restored, "cube control", "kubectl", 7, 7, R2, CorrectionState.Detached, first.Id);
        var third = Row(CorrectionKind.Restored, "cube control", "kubectl", 7, 9, R3, undoes: second.Id);

        Shape(Build(KUBECTL, first, second, third)).ShouldBe($"in: {KUBECTL} | {CUBE} | misheard");
    }

    [Test]
    public void Build_WhenTheRemovedLineHadCleanText_ShouldGoInWithEmptyCleanText()
    {
        var removal = Row(CorrectionKind.Removed, "Thanks for watching!", "", 0, 5);
        removal.CleanBefore = "Thanks for watching!";
        removal.CleanAfter = "";

        var result = ExportLines.Build(new ExportLineInput(3, null, 0, 0, null, null, "th", [removal], R2, Cutoff));

        result.Line.ShouldNotBeNull().CleanText.ShouldBe("");
    }

    [Test]
    public void Build_WhenARestoreHasNoTarget_ShouldLeaveItOutAsHistoryInconsistent()
    {
        Build(KUBECTL, Row(CorrectionKind.Restored, "cube control", "kubectl", 7, 5, undoes: Guid.NewGuid())).LeftOut.ShouldBe(ExportLines.HISTORY_INCONSISTENT);
    }

    [Test]
    public void Build_WhenARestoreLoops_ShouldLeaveItOutAsHistoryInconsistent()
    {
        var first = Row(CorrectionKind.Restored, "cube control", "kubectl", 7, 5);
        var second = Row(CorrectionKind.Restored, "cube control", "kubectl", 7, 6, undoes: first.Id);
        first.UndoesId = second.Id;

        Build(KUBECTL, first, second).LeftOut.ShouldBe(ExportLines.HISTORY_INCONSISTENT);
    }

    [Test]
    public void Build_WhenARestoreEndsAtAnUndoRow_ShouldLeaveItOutAsHistoryInconsistent()
    {
        var target = Misheard(run: R1, state: CorrectionState.Detached);
        var undo = UndoOf(target);
        var restored = Row(CorrectionKind.Restored, "cube control", "kubectl", 7, 8, undoes: undo.Id);

        Build(KUBECTL, target, undo, restored).LeftOut.ShouldBe(ExportLines.HISTORY_INCONSISTENT);
    }

    [Test]
    public void Build_WhenThereIsNoLineAndNoRemoval_ShouldLeaveItOutAsHistoryInconsistent()
    {
        Build(null, Misheard()).LeftOut.ShouldBe(ExportLines.HISTORY_INCONSISTENT);
    }
}
