using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Speakers.Data;

// Who a line belongs to. The hand-set speaker beats the machine's, a merged speaker is followed to the one it went into, and
// a removed speaker (or a merge loop) gives no one.
public static class EffectiveSpeakers
{
    public static Guid? Of(RecordingSegment segment, IReadOnlyDictionary<Guid, Speaker> speakers)
        => Resolve(segment.HandSpeakerId ?? segment.MachineSpeakerId, speakers);

    public static Guid? Resolve(Guid? speakerId, IReadOnlyDictionary<Guid, Speaker> speakers)
    {
        var seen = new HashSet<Guid>();
        var current = speakerId;
        while (current is { } id)
        {
            if (!seen.Add(id) || !speakers.TryGetValue(id, out var speaker) || speaker.RemovedAt != null)
            {
                return null;
            }

            if (speaker.MergedIntoId == null)
            {
                return id;
            }

            current = speaker.MergedIntoId;
        }

        return null;
    }
}
