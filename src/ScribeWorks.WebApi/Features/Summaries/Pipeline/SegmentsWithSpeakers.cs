using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;

namespace ScribeWorks.WebApi.Features.Summaries.Pipeline;

// A recording's transcript as the model gets it (D6). Each segment carries its effective speaker's label, but only when
// speaker identification finished and found more than one person; otherwise no segment carries one.
public static class SegmentsWithSpeakers
{
    public static async Task<List<TranscriptSegment>> LoadAsync(AppDbContext db, Recording recording, CancellationToken cancellationToken)
    {
        var rows = await db.RecordingSegments.AsNoTracking()
            .Where(s => s.RecordingId == recording.Id)
            .OrderBy(s => s.Index)
            .ToListAsync(cancellationToken);
        var speakers = recording.SpeakersState == SpeakersState.Done
            ? await db.Speakers.AsNoTracking().Where(s => s.RecordingId == recording.Id).ToDictionaryAsync(s => s.Id, cancellationToken)
            : [];
        var identified = speakers.Values.Count(s => s.RemovedAt == null && s.MergedIntoId == null) > 1;
        return [.. rows.Select(s => new TranscriptSegment(s.Index, s.StartMs, s.EndMs, s.Text, identified ? LabelOf(s, speakers) : null))];
    }

    private static string? LabelOf(RecordingSegment segment, IReadOnlyDictionary<Guid, Speaker> speakers)
        => EffectiveSpeakers.Of(segment, speakers) is { } id ? SpeakerLabel.Of(speakers[id]) : null;
}
