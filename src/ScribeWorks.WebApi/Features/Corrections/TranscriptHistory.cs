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
        foreach (var row in rowsNewestFirst)
        {
            // A detached row with no snapshot is either a span a split cut across (it stayed on the first half and no longer fits the
            // line: nothing to undo) or an older row of a transcription whose snapshot is on a newer row (it fits and is undone).
            if (row.State == CorrectionState.Detached && row.LineSnapshot is null && !Fits(line, row))
            {
                continue;
            }

            // A row with a snapshot that is of another transcription than the line's was made on a line that Transcribe again
            // deleted, and its change (and its detached siblings') is in the snapshot (D14): continue from there. A row of a run the
            // line does not know yet counts as another one. Without a snapshot the row cannot be placed, except the first row, which
            // says which run the stored line is of.
            if (row.LineSnapshot is { } snapshot && (held is null || held != row.TranscriptionRunId))
            {
                line = snapshot;
            }
            else if (held is { } current && current != row.TranscriptionRunId)
            {
                throw new InvalidOperationException($"Correction {row.Id} belongs to an earlier transcription and has no line snapshot to continue from.");
            }

            held = row.TranscriptionRunId;
            line = row.Kind == CorrectionKind.Undo ? Reapply(line, row, rowsNewestFirst) : Undo(line, row);
        }

        return line;
    }

    private static bool Fits(string line, TranscriptCorrection row)
    {
        if (row.Kind == CorrectionKind.Undo)
        {
            return false;
        }

        if (row.WholeLine || row.Kind == CorrectionKind.Removed)
        {
            return line == row.RawAfter;
        }

        var end = row.CharStart + row.RawAfter.Length;
        return row.CharStart >= 0 && end <= line.Length && string.CompareOrdinal(line, row.CharStart, row.RawAfter, 0, row.RawAfter.Length) == 0;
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
