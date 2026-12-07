using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Contracts;

namespace ScribeWorks.WebApi.Features.Speakers;

// Who spoke when: consecutive lines of one speaker joined into one block.
public static class SpeakerTimeline
{
    public static IReadOnlyList<TimelineBlock> Build(IReadOnlyList<RecordingSegment> segments, IReadOnlyDictionary<int, Guid?> speakerOfSegment)
    {
        var blocks = new List<TimelineBlock>();
        var open = false;
        foreach (var segment in segments)
        {
            if (speakerOfSegment[segment.Index] is not { } speakerId)
            {
                open = false;
                continue;
            }

            var end = (int)segment.EndMs;
            if (open && blocks[^1].SpeakerId == speakerId)
            {
                blocks[^1] = blocks[^1] with { EndMs = Math.Max(blocks[^1].EndMs, end) };
            }
            else
            {
                blocks.Add(new TimelineBlock(speakerId, (int)segment.StartMs, end, RecordingLabels.Clock(segment.StartMs)));
                open = true;
            }
        }

        return blocks;
    }
}
