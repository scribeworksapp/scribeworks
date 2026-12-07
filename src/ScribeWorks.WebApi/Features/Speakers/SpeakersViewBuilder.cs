using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Speakers;

// Builds the speakers block of a recording view, and the speaker of each segment.
public interface ISpeakersView
{
    // The segments are the recording's, in order. SpeakerOfSegment is keyed by segment Index.
    Task<SpeakersResult> BuildAsync(Recording recording, IReadOnlyList<RecordingSegment> segments);
}

[RegisterPerRequest(For = typeof(ISpeakersView))]
public class SpeakersViewBuilder(AppDbContext db, ICurrentUser currentUser) : ISpeakersView
{
    public async Task<SpeakersResult> BuildAsync(Recording recording, IReadOnlyList<RecordingSegment> segments)
    {
        var speakers = await db.Speakers.AsNoTracking().Where(s => s.RecordingId == recording.Id).ToDictionaryAsync(s => s.Id);
        var speakerOfSegment = segments.ToDictionary(s => s.Index, s => EffectiveSpeakers.Of(s, speakers));
        var myName = await MyNameAsync();
        var rows = SpeakerRows.Build(segments, speakerOfSegment, speakers, myName);
        var state = SpeakerStateLabels.StateOf(recording);
        var isDone = recording.SpeakersState == SpeakersState.Done;
        // Temporary behaviour; the analyzer would fail the build on the marker below.
#pragma warning disable S1135
        // TODO: the view-labels work fills SourceTag, FooterLabel, PeopleLabel and PeopleCount; they are null until then.
#pragma warning restore S1135
        var view = new SpeakersView(
            state,
            recording.SpeakersState is SpeakersState.Queued or SpeakersState.Running ? recording.SpeakersProgress : null,
            SpeakerStateLabels.StatusOf(recording, state),
            SpeakerStateLabels.ErrorOf(recording),
            isDone && recording.SpeakersFoundAt is { } found
                ? $"{RecordingLabels.Moment(found, recording.RecordedOffset)} · on server"
                : null,
            isDone ? recording.SpeakersEngine : null,
            SpeakerStateLabels.FixesOf(rows, segments),
            SpeakerStateLabels.ShortOf(rows),
            rows,
            SpeakerTimeline.Build(segments, speakerOfSegment),
            recording.SpeakersSource switch { SpeakersSource.Phone => "phone", SpeakersSource.Server => "server", _ => null },
            null, // SourceTag
            null, // FooterLabel
            null, // PeopleLabel
            null); // PeopleCount
        return new SpeakersResult(view, speakerOfSegment);
    }

    private async Task<string?> MyNameAsync()
        => currentUser.Id is { } id ? await db.Users.AsNoTracking().Where(u => u.Id == id).Select(u => u.Name).SingleOrDefaultAsync() : null;
}
