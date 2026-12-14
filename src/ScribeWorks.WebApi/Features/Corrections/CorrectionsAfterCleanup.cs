using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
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
        var found = Locate(clean.Text, heard, row.WholeLine);
        if (carried || found < 0 || CorrectionLine.CurrentStart(ordered, index) is not { } start || !raw.AsSpan().Slice(Math.Min(start, raw.Length)).StartsWith(row.RawAfter, StringComparison.Ordinal))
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
