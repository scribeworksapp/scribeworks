using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// Splitting a line (D36, D37). A correction wholly in the second part moves to the new line; one whose words the cut runs through
// stays with the first part and is marked cut, and so is every older applied change that lies under its words (D43).
[RegisterPerRequest(For = typeof(ICorrectionsOnSplit))]
public sealed class CorrectionsOnSplit(AppDbContext db, ITranscriptionRuns runs) : ICorrectionsOnSplit
{
    public async Task MoveAsync(Guid recordingId, int index, int newIndex, int atChar, int? cleanShift)
    {
        var current = await runs.LatestAsync(recordingId);
        if (current is null)
        {
            return;
        }

        // Every applied or undone row of the line, so an undo row and the row it undoes always travel together. Rows of an earlier
        // transcription stay on the first part with their snapshot.
        var rows = await db.TranscriptCorrections.Where(c => c.RecordingId == recordingId && c.SegmentIndex == index && c.TranscriptionRunId == current.Id).ToListAsync();

        // Walk from the newest change back. [zoneStart, zoneEnd) is the part of the line, as it was after the change being looked at,
        // that the cut has made unusable: from the end of the first part as stored (its trailing spaces are gone) to the cut, widened
        // by every change that overlaps it. A change wholly after the zone moves to the new line by `offset`; one wholly before it
        // stays; one that overlaps it is entangled.
        var first = await db.RecordingSegments.SingleAsync(s => s.RecordingId == recordingId && s.Index == index);
        var zoneStart = first.Text.Length;
        var zoneEnd = atChar;
        var offset = atChar;
        var cleanOffset = cleanShift;
        foreach (var row in CorrectionLine.Ordered(rows).AsEnumerable().Reverse())
        {
            var start = row.CharStart;
            var end = start + row.RawAfter.Length;
            var delta = row.RawAfter.Length - row.RawBefore.Length;
            if (start >= zoneEnd)
            {
                row.SegmentIndex = newIndex;
                row.CharStart = start - offset;
                row.CleanCharStart = row.CleanCharStart - cleanOffset;
                continue;
            }

            if (end > zoneStart)
            {
                // The rebuild skips a cut row, so nothing older that lies under its words may reach into the part it leaves. An undone
                // row keeps its state: the rebuild skips it because its undo row is cut (D43).
                if (row.State == CorrectionState.Applied)
                {
                    row.State = CorrectionState.Cut;
                }

                zoneStart = Math.Min(zoneStart, start);
                zoneEnd = Math.Max(zoneEnd, end) - delta;
            }
            else
            {
                zoneStart -= delta;
                zoneEnd -= delta;
            }

            offset -= delta;
            if (row.CleanBefore is not null && row.CleanAfter is not null)
            {
                cleanOffset -= row.CleanAfter.Length - row.CleanBefore.Length;
            }
        }
    }
}
