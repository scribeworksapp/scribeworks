using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Features.Corrections.Export;

// Which lines go in the export and what each one carries (C5, "Which lines go in"). Pure: no database and no clock.
public static class ExportLines
{
    public const string SPLIT_CUT = "split_cut";
    public const string HISTORY_INCONSISTENT = "history_inconsistent";
    public const string NO_TIME_SPAN = "no_time_span";

    public static ExportLineResult Build(ExportLineInput input) => Build(input, input.Rows.ToDictionary(r => r.Id));

    // byId is the input's rows by id; a caller that builds many lines of one recording makes it once.
    public static ExportLineResult Build(ExportLineInput input, IReadOnlyDictionary<Guid, TranscriptCorrection> byId)
    {
        var current = input.Rows.Where(r => r.SegmentIndex == input.Index && r.TranscriptionRunId == input.RunId).ToList();
        var own = current.Where(r => IsOwn(r.Kind)).Select(r => (Row: r, Kind: EffectiveKind(r, byId))).ToList();

        // 1. A candidate has a counted own row inside the period.
        if (!own.Any(o => o.Row.State is CorrectionState.Applied or CorrectionState.Cut && o.Row.At >= input.Cutoff && o.Kind is null or CorrectionKind.Misheard or CorrectionKind.Cleanup or CorrectionKind.Removed))
        {
            return ExportLineResult.Out;
        }

        // 2. A split cut it.
        if (current.Any(r => r.State == CorrectionState.Cut))
        {
            return ExportLineResult.Left(SPLIT_CUT);
        }

        var ordered = CorrectionLine.Ordered(current);

        // A restore whose chain breaks (no target, a loop, or an undo row at the end) or a missing line without a removal: the history cannot be trusted.
        var removal = input.Raw is null ? ordered.LastOrDefault(r => r.State == CorrectionState.Applied && EffectiveKind(r, byId) == CorrectionKind.Removed) : null;
        if (own.Any(o => o.Row.State == CorrectionState.Applied && o.Kind is null) || (input.Raw is null && removal is null))
        {
            return ExportLineResult.Left(HISTORY_INCONSISTENT);
        }

        // 3. A rewrite is left out of training.
        if (own.Any(o => o.Row.State == CorrectionState.Applied && o.Kind == CorrectionKind.Rewrite))
        {
            return ExportLineResult.Out;
        }

        // 4. What the speech model wrote: the line undone by every row of this run, newest first.
        var text = input.Raw ?? "";
        string heard;
        try
        {
            heard = TranscriptHistory.Rebuild(text, [.. Enumerable.Reverse(ordered)]);
        }
        catch (InvalidOperationException)
        {
            return ExportLineResult.Left(HISTORY_INCONSISTENT);
        }

        // 5. Nothing changed, and no clean-up or removal to show.
        var applied = ordered.Where(r => IsOwn(r.Kind)).Select(r => (Row: r, Kind: EffectiveKind(r, byId))).Where(o => o.Row.State == CorrectionState.Applied).ToList();
        if (text == heard && !applied.Any(o => o.Kind is CorrectionKind.Cleanup or CorrectionKind.Removed))
        {
            return ExportLineResult.Out;
        }

        // 6. A line needs a time span to be cut.
        var start = removal?.StartMs ?? input.StartMs;
        var end = removal?.EndMs ?? input.EndMs;
        if (end <= start)
        {
            return ExportLineResult.Left(NO_TIME_SPAN);
        }

        var newest = own.OrderBy(o => o.Row.At).ThenBy(o => o.Row.Id).Select(o => o.Row).Last();
        var clean = input.Clean;
        if (removal is not null)
        {
            clean = removal.CleanBefore is null ? null : "";
        }

        return ExportLineResult.In(new ExportedLine(
            input.Index,
            start,
            end,
            text,
            heard,
            clean,
            input.Language ?? newest.Language ?? input.RecordingLanguage,
            Changes(applied, byId),
            newest.CleanupMode?.ToString().ToLowerInvariant(),
            newest.CleanupModel));
    }

    // Applied own rows, oldest first. A restore whose target is an applied row of the same line and run (Clean up again) is folded into it.
    private static List<ExportChange> Changes(List<(TranscriptCorrection Row, CorrectionKind? Kind)> applied, IReadOnlyDictionary<Guid, TranscriptCorrection> byId)
        => [.. applied
            .Where(o => o.Kind is not null && !IsFolded(o.Row, byId))
            .Select(o => new ExportChange(o.Kind!.Value.ToString().ToLowerInvariant(), o.Row.RawBefore, o.Row.RawAfter, o.Row.CleanBefore, o.Row.CleanAfter))];

    private static bool IsFolded(TranscriptCorrection row, IReadOnlyDictionary<Guid, TranscriptCorrection> byId)
        => row.Kind == CorrectionKind.Restored && row.UndoesId is { } id && byId.TryGetValue(id, out var target)
            && target.State == CorrectionState.Applied && target.SegmentIndex == row.SegmentIndex && target.TranscriptionRunId == row.TranscriptionRunId;

    private static bool IsOwn(CorrectionKind kind) => kind != CorrectionKind.Undo;

    // A restored row takes the kind of the row it puts back, followed through any chain of restored rows. Null when the chain breaks.
    private static CorrectionKind? EffectiveKind(TranscriptCorrection row, IReadOnlyDictionary<Guid, TranscriptCorrection> byId)
    {
        var seen = new HashSet<Guid>();
        var at = row;
        while (at.Kind == CorrectionKind.Restored)
        {
            if (!seen.Add(at.Id) || at.UndoesId is not { } id || !byId.TryGetValue(id, out var target))
            {
                return null;
            }

            at = target;
        }

        return at.Kind == CorrectionKind.Undo ? null : at.Kind;
    }
}
