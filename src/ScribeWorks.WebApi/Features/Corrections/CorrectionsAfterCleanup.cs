using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Cleanup.Text;
using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// Clean up again (D20). Clean-up reads the corrected raw line, so most corrections carry through. When a corrected word comes back
// wrong in the new clean line, it is put back there, and a restored row says so.
[RegisterPerRequest(For = typeof(ICorrectionsAfterCleanup))]
public sealed class CorrectionsAfterCleanup(AppDbContext db, ITranscriptionRuns runs, TimeProvider clock) : ICorrectionsAfterCleanup
{
    public async Task ApplyAsync(Guid recordingId, int? fromIndex, int? toIndex)
    {
        var current = await runs.LatestAsync(recordingId);
        if (current is null)
        {
            return;
        }

        var rows = await db.TranscriptCorrections
            .Where(c => c.RecordingId == recordingId && c.TranscriptionRunId == current.Id
                && (fromIndex == null || c.SegmentIndex >= fromIndex) && (toIndex == null || c.SegmentIndex <= toIndex))
            .ToListAsync();
        if (rows.Count == 0)
        {
            return;
        }

        var indexes = rows.Select(r => r.SegmentIndex).Distinct().ToList();
        var cleans = await db.CleanSegments.Where(s => s.RecordingId == recordingId && indexes.Contains(s.Index)).ToDictionaryAsync(s => s.Index);
        var raws = await db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == recordingId && indexes.Contains(s.Index)).ToDictionaryAsync(s => s.Index, s => s.Text);
        var mode = (await db.CleanTranscripts.AsNoTracking().SingleOrDefaultAsync(t => t.RecordingId == recordingId))?.RequestedMode;
        var added = 0;
        foreach (var line in rows.GroupBy(r => r.SegmentIndex))
        {
            if (!cleans.TryGetValue(line.Key, out var clean) || !raws.TryGetValue(line.Key, out var raw))
            {
                continue;
            }

            var ordered = CorrectionLine.Ordered(line);
            var at = clock.GetUtcNow();
            if (ordered.Count > 0 && at <= ordered[^1].At)
            {
                at = ordered[^1].At;
            }

            for (var i = 0; i < ordered.Count; i++)
            {
                if (PutBack(ordered, i, clean, raw, mode, at.AddTicks(added + 1)) is { } restored)
                {
                    db.TranscriptCorrections.Add(restored);
                    added++;
                }
            }
        }

        if (added > 0)
        {
            await db.SaveChangesAsync();
        }
    }

    // Puts one applied correction back in the clean line when its words came back wrong. Null when they carried through, when the
    // wrong words are not there either, or when the correction is no longer in the raw line.
    private static TranscriptCorrection? PutBack(IReadOnlyList<TranscriptCorrection> ordered, int index, CleanSegment clean, string raw, CleanupMode? mode, DateTimeOffset at)
    {
        var row = ordered[index];
        if (row.State != CorrectionState.Applied || row.Kind is CorrectionKind.Undo or CorrectionKind.Removed || row.CleanBefore is not { Length: > 0 } heard || row.CleanAfter is not { } written)
        {
            return null;
        }

        var carried = Locate(clean.Text, written, row.WholeLine) >= 0;
        if (carried || CorrectionLine.CurrentStart(ordered, index) is not { } start || !raw.AsSpan().Slice(Math.Min(start, raw.Length)).StartsWith(row.RawAfter, StringComparison.Ordinal))
        {
            return null;
        }

        var found = row.WholeLine ? Locate(clean.Text, heard, true) : Wrong(raw, start, row.RawAfter.Length, clean, heard);
        if (found < 0)
        {
            return null;
        }

        clean.Fixes = DropAndShift(clean.Fixes, found, found + heard.Length, written.Length - heard.Length);
        clean.Text = string.Concat(clean.Text.AsSpan(0, found), written, clean.Text.AsSpan(found + heard.Length));
        return new TranscriptCorrection
        {
            Id = Guid.NewGuid(),
            RecordingId = row.RecordingId,
            UserId = row.UserId,
            At = at,
            SegmentIndex = row.SegmentIndex,
            StartMs = row.StartMs,
            EndMs = row.EndMs,
            CharStart = start,

            // The raw line is not touched, so its span is the same before and after.
            RawBefore = row.RawAfter,
            RawAfter = row.RawAfter,
            CleanBefore = heard,
            CleanAfter = written,
            CleanCharStart = found,
            Kind = CorrectionKind.Restored,
            UndoesId = row.Id,
            TranscriptionRunId = row.TranscriptionRunId,

            // The model of the run that made the new clean line is not known until the runner stores it.
            CleanupMode = mode,
            Language = row.Language,
            State = CorrectionState.Applied,
            WholeLine = row.WholeLine,
        };
    }

    // Where the wrong words stand in the clean line, or -1. They must lie between the clean words that line up with the raw words just
    // before and just after the corrected span, and the clean line must hold more of them than the corrected raw line does: a right
    // word that stands elsewhere in the line is not a correction coming back wrong.
    private static int Wrong(string raw, int start, int length, CleanSegment clean, string heard)
    {
        if (CorrectionLine.All(clean.Text, heard).Count() <= CorrectionLine.All(raw, heard).Count())
        {
            return -1;
        }

        var alignment = WordDiff.Align(raw, clean.Text, CleanupFixSpans.From(clean.Fixes));
        var end = start + length;
        var starts = alignment.RawStarts;
        var inSpan = Enumerable.Range(0, starts.Count).Where(i => starts[i] < end && (i + 1 == starts.Count || starts[i + 1] > start)).ToList();
        var from = 0;
        var to = clean.Text.Length;
        if (inSpan.Count > 0)
        {
            var before = alignment.Matches.Where(m => m.Raw < inSpan[0]).Select(m => ((int Raw, int Item)?)m).LastOrDefault();
            var after = alignment.Matches.Where(m => m.Raw > inSpan[^1]).Select(m => ((int Raw, int Item)?)m).FirstOrDefault();
            if (before is { } b)
            {
                from = b.Item + 1 < alignment.ItemStarts.Count ? alignment.ItemStarts[b.Item + 1] : clean.Text.Length;
            }

            if (after is { } a)
            {
                to = alignment.ItemStarts[a.Item];
            }
        }

        if (to < from)
        {
            return -1;
        }

        var hit = CorrectionLine.Find(clean.Text[from..to], heard);
        return hit < 0 ? -1 : from + hit;
    }

    // Where the words stand in the clean line, or -1. A whole-line correction holds the whole line.
    private static int Locate(string clean, string words, bool wholeLine)
    {
        if (wholeLine)
        {
            return clean == words ? 0 : -1;
        }

        return CorrectionLine.Find(clean, words);
    }

    // A vocabulary fix the change touches is dropped; one after it moves by what the change added or removed.
    private static List<CleanSegmentFix> DropAndShift(IReadOnlyList<CleanSegmentFix> fixes, int from, int to, int delta)
        => [.. fixes.Where(f => f.End <= from || f.Start >= to).Select(f => f.Start >= to ? f with { Start = f.Start + delta, End = f.End + delta } : f)];
}
