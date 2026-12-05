using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;

namespace ScribeWorks.WebApi.Features.Summaries.Pipeline;

// Receives the engine's progress and writes it as it happens, so a card (and a retry after a failure) sees each part the
// moment it is done. The engine calls Report one at a time and the runner awaits it, so the context is never used twice at once.
internal sealed class PartSaver(AppDbContext db, Summary summary, TimeProvider clock) : IProgress<PartProgress>
{
    // True once a part has finished since TakeProgress was last called: a failure after progress is a new failure.
    private bool _finishedAny;

    public void Report(PartProgress value)
    {
        var now = clock.GetUtcNow();
        if (value.Phase == PartPhase.Summarising)
        {
            summary.State = SummaryState.Summarising;
            summary.PartsDone = value.Done;
            summary.PartsTotal = value.Total;
        }
        else
        {
            summary.State = SummaryState.Combining;
            summary.PartsDone = summary.PartsTotal;
        }

        if (value.Finished is { } note)
        {
            db.SummaryParts.Add(new SummaryPart
            {
                RecordingId = summary.RecordingId,
                Index = note.Index,
                FirstSegmentIndex = note.FirstSegmentIndex,
                LastSegmentIndex = note.LastSegmentIndex,
                Notes = note.Notes,
                CreatedAt = now,
            });
            _finishedAny = true;
        }

        summary.UpdatedAt = now;
        db.SaveChanges();
    }

    public bool TakeProgress()
    {
        var result = _finishedAny;
        _finishedAny = false;
        return result;
    }

    public async Task<IReadOnlyList<PartNote>> SavedAsync(CancellationToken cancellationToken)
        => await db.SummaryParts
            .Where(p => p.RecordingId == summary.RecordingId)
            .OrderBy(p => p.Index)
            .Select(p => new PartNote(p.Index, p.FirstSegmentIndex, p.LastSegmentIndex, p.Notes))
            .ToListAsync(cancellationToken);
}
