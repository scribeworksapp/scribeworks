using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// Transcribe again (D5, D14). Before: the newest row of each corrected line gets that line's text, so earlier versions can still be
// rebuilt. After: a correction whose wrong words turn up again in a new line at the same time is put back as a restored row; every
// correction the replace left behind is detached.
[RegisterPerRequest(For = typeof(ICorrectionsAroundReplace))]
public sealed class CorrectionsAroundReplace(AppDbContext db, ITranscriptionRuns runs, TimeProvider clock) : ICorrectionsAroundReplace
{
    // A line's time is estimated or rounded, so a new line, and where a word sits in it, may be a little off.
    private const long SLACK_MS = 1000;

    public async Task BeforeAsync(Guid recordingId)
    {
        var current = await runs.LatestAsync(recordingId);
        if (current is null)
        {
            return;
        }

        var rows = await db.TranscriptCorrections.Where(c => c.RecordingId == recordingId && c.TranscriptionRunId == current.Id).ToListAsync();
        var lines = await db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == recordingId).ToDictionaryAsync(s => s.Index, s => s.Text);
        foreach (var line in rows.GroupBy(r => r.SegmentIndex))
        {
            // A cut row is skipped by the rebuild, so it never carries the snapshot (D7).
            var newest = CorrectionLine.Ordered(line).LastOrDefault();
            if (newest is { LineSnapshot: null })
            {
                newest.LineSnapshot = lines.GetValueOrDefault(line.Key, string.Empty);
            }
        }

        await db.SaveChangesAsync();
    }

    public async Task AfterAsync(Guid recordingId, Guid runId)
    {
        var left = await db.TranscriptCorrections.Where(c => c.RecordingId == recordingId && c.TranscriptionRunId != runId && c.State == CorrectionState.Applied).ToListAsync();
        if (left.Count == 0)
        {
            return;
        }

        var lines = await db.RecordingSegments.Where(s => s.RecordingId == recordingId).ToListAsync();

        // The text each old line had when it was replaced: Before wrote it on the newest row of every corrected line.
        var snapshots = (await db.TranscriptCorrections
                .Where(c => c.RecordingId == recordingId && c.TranscriptionRunId != runId && c.LineSnapshot != null && (c.State == CorrectionState.Applied || c.State == CorrectionState.Undone))
                .Select(c => new { c.TranscriptionRunId, c.SegmentIndex, c.LineSnapshot })
                .ToListAsync())
            .GroupBy(c => (c.TranscriptionRunId, c.SegmentIndex))
            .ToDictionary(g => g.Key, g => g.First().LineSnapshot!);
        var restored = false;

        // A restored row is newer than every row before it, even when the clock has not moved: the rebuild goes by time.
        var now = clock.GetUtcNow();
        var newest = left.Max(r => r.At);
        if (now <= newest)
        {
            now = newest.AddTicks(1);
        }

        var count = 0;
        foreach (var row in left.OrderBy(r => r.At))
        {
            if (WantsRestoring(row) && Restore(row, lines, snapshots.GetValueOrDefault((row.TranscriptionRunId, row.SegmentIndex)), runId, now.AddTicks(count)) is { } put)
            {
                db.TranscriptCorrections.Add(put);
                restored = true;
                count++;
            }
        }

        foreach (var row in left)
        {
            row.State = CorrectionState.Detached;
        }

        if (restored)
        {
            (await db.Recordings.SingleAsync(r => r.Id == recordingId)).Words = RecordingLabels.Words(lines.Select(l => l.Text));
        }

        await db.SaveChangesAsync();
    }

    private static List<int> Hits(string text, TranscriptCorrection row)
    {
        if (row.WholeLine)
        {
            return text == row.RawBefore ? [0] : [];
        }

        return [.. CorrectionLine.All(text, row.RawBefore)];
    }

    // A change of words. An undo, a removed line and a restore that left the raw line alone have no wrong words to look for.
    private static bool WantsRestoring(TranscriptCorrection row)
        => row.Kind is not (CorrectionKind.Undo or CorrectionKind.Removed) && row.RawBefore.Length > 0 && row.RawBefore != row.RawAfter;

    // Puts the correction back where the wrong words turn up again at the time it was made (D5). Only a line that holds more of the wrong
    // words than the old line did can have them back: a right word that merely stands elsewhere in the line is left alone. The hit
    // nearest the time of the correction is taken; null when two are equally near, or when no new line has one.
    private static TranscriptCorrection? Restore(TranscriptCorrection row, List<RecordingSegment> lines, string? snapshot, Guid runId, DateTimeOffset now)
    {
        var before = snapshot is null ? 0 : Hits(snapshot, row).Count;
        var wanted = row.StartMs + (long)((row.EndMs - row.StartMs) * (snapshot is { Length: > 0 } ? Math.Min(1.0, (double)row.CharStart / snapshot.Length) : 0.5));
        var found = new List<(RecordingSegment Line, int At, long Distance)>();
        foreach (var l in lines.Where(l => l.StartMs <= row.EndMs + SLACK_MS && l.EndMs >= row.StartMs - SLACK_MS))
        {
            var hits = Hits(l.Text, row);
            if (hits.Count <= before)
            {
                continue;
            }

            foreach (var hit in hits)
            {
                var time = l.StartMs + (long)((l.EndMs - l.StartMs) * (l.Text.Length > 0 ? (double)hit / l.Text.Length : 0));
                // A new line may join several old ones: a hit outside the time of the corrected line belongs to another line.
                if (time >= row.StartMs - SLACK_MS && time <= row.EndMs + SLACK_MS)
                {
                    found.Add((l, hit, Math.Abs(time - wanted)));
                }
            }
        }

        found.Sort((x, y) => x.Distance.CompareTo(y.Distance));
        if (found.Count == 0 || (found.Count > 1 && found[0].Distance == found[1].Distance))
        {
            return null;
        }

        var (line, at, _) = found[0];
        line.Text = string.Concat(line.Text.AsSpan(0, at), row.RawAfter, line.Text.AsSpan(at + row.RawBefore.Length));
        return new TranscriptCorrection
        {
            Id = Guid.NewGuid(),
            RecordingId = row.RecordingId,
            UserId = row.UserId,
            At = now,
            SegmentIndex = line.Index,
            StartMs = line.StartMs,
            EndMs = line.EndMs,
            CharStart = at,
            RawBefore = row.RawBefore,
            RawAfter = row.RawAfter,
            CleanBefore = row.CleanBefore,
            CleanAfter = row.CleanAfter,
            Kind = CorrectionKind.Restored,
            UndoesId = row.Id,
            TranscriptionRunId = runId,
            CleanupMode = row.CleanupMode,
            CleanupModel = row.CleanupModel,
            Language = row.Language ?? line.Language,
            State = CorrectionState.Applied,
            WholeLine = row.WholeLine,
        };
    }
}
