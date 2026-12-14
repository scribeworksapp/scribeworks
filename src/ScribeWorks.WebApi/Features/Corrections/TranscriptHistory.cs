using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// The rule that turns the history of a line back into an earlier version of it (D11). The history holds only changes, so a line
// before a change is rebuilt from the current line by undoing the changes newest first.
public static class TranscriptHistory
{
    // currentRawLine is the raw line as stored now ("" for a line that was removed). rowsNewestFirst are the corrections of that
    // line in the order they were saved, newest first; an undo row's target must be in the list. The result is the raw line before
    // the oldest row. Throws InvalidOperationException when a row does not fit the line it is undone on: the history is then
    // inconsistent, which is what the tasks that write rows use this to find.
    public static string Rebuild(string currentRawLine, IReadOnlyList<TranscriptCorrection> rowsNewestFirst)
    {
        var line = currentRawLine;
        // The transcription whose text `line` holds now; unknown until the first row says so.
        Guid? held = null;

        // An undo row that a split cut is skipped, so the row it undoes (still undone) is skipped with it.
        var cutUndos = rowsNewestFirst.Where(r => r.Kind == CorrectionKind.Undo && r.State == CorrectionState.Cut && r.UndoesId is not null).Select(r => r.UndoesId).ToHashSet();
        foreach (var row in rowsNewestFirst)
        {
            // A row with a snapshot of another transcription than the line's was made on a line that Transcribe again deleted, and
            // its change (and its older siblings') is in the snapshot (D14): continue from there. A line that holds no run yet counts
            // as another one.
            if (row.LineSnapshot is { } snapshot && (held is null || held != row.TranscriptionRunId))
            {
                line = snapshot;
                held = row.TranscriptionRunId;
            }

            // A split cut across this span, so its words sit on two lines and nothing can be undone on this one.
            if (row.State == CorrectionState.Cut || (row.State == CorrectionState.Undone && cutUndos.Contains(row.Id)))
            {
                continue;
            }

            held ??= row.TranscriptionRunId;
            if (held != row.TranscriptionRunId)
            {
                throw new InvalidOperationException($"Correction {row.Id} belongs to an earlier transcription and has no line snapshot to continue from.");
            }

            line = row.Kind == CorrectionKind.Undo ? Reapply(line, row, rowsNewestFirst) : Undo(line, row);
        }

        return line;
    }

    // Puts RawBefore back in place of RawAfter.
    private static string Undo(string line, TranscriptCorrection row)
    {
        if (row.WholeLine || row.Kind == CorrectionKind.Removed)
        {
            return line == row.RawAfter ? row.RawBefore : throw Inconsistent(row);
        }

        return Swap(line, row, row.RawAfter, row.RawBefore);
    }

    // An undo row undoes a row that was applied: going back past it applies that row again.
    private static string Reapply(string line, TranscriptCorrection undo, IReadOnlyList<TranscriptCorrection> rows)
    {
        var target = rows.FirstOrDefault(r => r.Id == undo.UndoesId) ?? throw new InvalidOperationException($"Correction {undo.Id} undoes {undo.UndoesId}, which is not in the history.");
        if (target.WholeLine || target.Kind == CorrectionKind.Removed)
        {
            return line == target.RawBefore ? target.RawAfter : throw Inconsistent(target);
        }

        return Swap(line, target, target.RawBefore, target.RawAfter);
    }

    private static string Swap(string line, TranscriptCorrection row, string found, string put)
    {
        var end = row.CharStart + found.Length;
        if (row.CharStart < 0 || end > line.Length || string.CompareOrdinal(line, row.CharStart, found, 0, found.Length) != 0)
        {
            throw Inconsistent(row);
        }

        return string.Concat(line.AsSpan(0, row.CharStart), put, line.AsSpan(end));
    }

    private static InvalidOperationException Inconsistent(TranscriptCorrection row)
        => new($"Correction {row.Id} does not fit the line it is undone on.");
}
