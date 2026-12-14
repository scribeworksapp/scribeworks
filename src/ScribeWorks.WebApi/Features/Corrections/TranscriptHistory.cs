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
        Guid? previousRun = null;
        foreach (var row in rowsNewestFirst)
        {
            // A detached row was made on a line that Transcribe again deleted; it does not apply to the new line.
            if (row.State == CorrectionState.Detached)
            {
                continue;
            }

            // Rows of an earlier transcription continue from the line as it was just before Transcribe again deleted it (D14).
            if (previousRun is { } run && run != row.TranscriptionRunId && row.LineSnapshot is { } snapshot)
            {
                line = snapshot;
            }

            previousRun = row.TranscriptionRunId;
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
