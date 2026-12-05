using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Features.Speakers;

// Builds the speakers block of a recording view, and the speaker of each segment.
public interface ISpeakersView
{
    // The segments are the recording's, in order. SpeakerOfSegment is keyed by segment Index.
    Task<SpeakersResult> BuildAsync(Recording recording, IReadOnlyList<RecordingSegment> segments);
}

// S1135 flags the marker as an error; it stays until the real class replaces this one.
#pragma warning disable S1135
[RegisterPerRequest(For = typeof(ISpeakersView))]
public class SpeakersViewBuilder : ISpeakersView
{
    public Task<SpeakersResult> BuildAsync(Recording recording, IReadOnlyList<RecordingSegment> segments)
    {
        // TODO: fill the labels, rows, timeline and each segment's speaker.
        var view = new SpeakersView(
            StateOf(recording),
            recording.SpeakersState is SpeakersState.Queued or SpeakersState.Running ? recording.SpeakersProgress : null,
            StatusLabelOf(recording),
            null,
            null,
            null,
            null,
            null,
            [],
            []);
        return Task.FromResult(new SpeakersResult(view, new Dictionary<int, Guid?>()));
    }
#pragma warning restore S1135

    private static string StateOf(Recording r) => r.AudioBlobKey == null
        ? "needs_audio"
        : r.SpeakersState switch
        {
            SpeakersState.Queued => "queued",
            SpeakersState.Running => "running",
            SpeakersState.Done => "done",
            SpeakersState.Failed => "failed",
            _ => "none",
        };

    private static string? StatusLabelOf(Recording r) => r.AudioBlobKey == null
        ? $"This recording's audio stayed on {r.PhoneName ?? "the phone"}. Open it on the phone and choose \"Upload audio for this one\"."
        : null;
}
