using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// Splitting a line (D36, D37). A correction wholly in the second part moves to the new line; one whose words the cut runs through
// stays with the first part and is marked cut, and so is every older change that could then no longer be undone on either part.
[RegisterPerRequest(For = typeof(ICorrectionsOnSplit))]
public sealed class CorrectionsOnSplit(AppDbContext db, ITranscriptionRuns runs) : ICorrectionsOnSplit
{
    public async Task MoveAsync(Guid recordingId, int index, int newIndex, int atChar)
    {
        var current = await runs.LatestAsync(recordingId);
        if (current is null)
        {
            return;
        }

        // Every applied or undone row of the line, so an undo row and the row it undoes always travel together. Rows of an earlier
        // transcription stay on the first part with their snapshot.
        var rows = await db.TranscriptCorrections.Where(c => c.RecordingId == recordingId && c.SegmentIndex == index && c.TranscriptionRunId == current.Id).ToListAsync();

        // Walk from the newest change back, keeping where the cut is in the line as it was after each change.
        var cut = atChar;
        var crossed = false;
        foreach (var row in CorrectionLine.Ordered(rows).AsEnumerable().Reverse())
        {
            var end = row.CharStart + row.RawAfter.Length;
            if (!crossed && row.CharStart >= cut)
            {
                row.SegmentIndex = newIndex;
                row.CharStart -= cut;
            }
            else if (end <= cut)
            {
                cut -= row.RawAfter.Length - row.RawBefore.Length;
            }
            else
            {
                // The cut is inside the words, or an older change lies past a cut one: the rebuild skips a cut row, so nothing older
                // than it may reach into the part it leaves.
                row.State = CorrectionState.Cut;
                if (!crossed)
                {
                    crossed = true;
                    cut = row.CharStart;
                }
            }
        }
    }
}
