using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Speakers;

// Builds the speakers block of a recording view, and the speaker of each segment.
public interface ISpeakersView
{
    // The segments are the recording's, in order. SpeakerOfSegment is keyed by segment Index.
    Task<SpeakersResult> BuildAsync(Recording recording, IReadOnlyList<RecordingSegment> segments);
}

[RegisterPerRequest(For = typeof(ISpeakersView))]
public class SpeakersViewBuilder(AppDbContext db, ICurrentUser currentUser, ISharedVoiceReader shared) : ISpeakersView
{
    public async Task<SpeakersResult> BuildAsync(Recording recording, IReadOnlyList<RecordingSegment> segments)
    {
        var speakers = await db.Speakers.AsNoTracking().Where(s => s.RecordingId == recording.Id).ToDictionaryAsync(s => s.Id);
        var speakerOfSegment = segments.ToDictionary(s => s.Index, s => EffectiveSpeakers.Of(s, speakers));
        var myName = await MyNameAsync();
        var matches = await MatchesAsync(recording, speakers.Values);
        var rows = SpeakerRows.Build(segments, speakerOfSegment, speakers, myName, matches);
        var state = SpeakerStateLabels.StateOf(recording);
        var isDone = recording.SpeakersState == SpeakersState.Done;
        var view = new SpeakersView(
            state,
            recording.SpeakersState is SpeakersState.Queued or SpeakersState.Running ? recording.SpeakersProgress : null,
            SpeakerStateLabels.StatusOf(recording, state),
            SpeakerStateLabels.ErrorOf(recording),
            isDone && recording.SpeakersFoundAt is { } found
                ? $"{RecordingLabels.Moment(found, recording.RecordedOffset)} · {SpeakerStateLabels.FoundSuffixOf(recording)}"
                : null,
            isDone ? recording.SpeakersEngine : null,
            SpeakerStateLabels.FixesOf(rows, segments),
            SpeakerStateLabels.ShortOf(rows),
            rows,
            SpeakerTimeline.Build(segments, speakerOfSegment),
            recording.SpeakersSource switch { SpeakersSource.Phone => "phone", SpeakersSource.Server => "server", _ => null },
            SpeakerStateLabels.SourceTagOf(recording),
            SpeakerStateLabels.FooterOf(recording),
            SpeakerStateLabels.PeopleOf(recording, rows.Count),
            SpeakerStateLabels.PeopleCountOf(recording, rows.Count),
            matches.NoteOf(speakers.Values.Where(s => s.MergedIntoId == null && s.RemovedAt == null)));
        return new SpeakersResult(view, speakerOfSegment);
    }

    // What the caller may know about matches. Nothing is read when no speaker has a match.
    private async Task<SpeakerMatchContext> MatchesAsync(Recording recording, IEnumerable<Speaker> speakers)
    {
        var live = speakers.Where(s => s.MergedIntoId == null && s.RemovedAt == null && s.VoiceMatch != VoiceMatch.None).ToList();
        var isOwner = currentUser.Id == recording.UserId;
        if (live.Count == 0)
        {
            return new SpeakerMatchContext(currentUser.Id, recording.UserId, false, new HashSet<Guid>(), new Dictionary<Guid, string>());
        }

        var subjects = live.Select(s => s.VoiceUserId ?? recording.UserId).Distinct().ToList();
        var signed = isOwner ? new HashSet<Guid>() : await shared.SignedAsync(subjects);
        var names = await db.Users.AsNoTracking().Where(u => subjects.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.Name);
        return new SpeakerMatchContext(currentUser.Id, recording.UserId, isOwner && await shared.IsOnAsync(), signed, names);
    }

    private async Task<string?> MyNameAsync()
        => currentUser.Id is { } id ? await db.Users.AsNoTracking().Where(u => u.Id == id).Select(u => u.Name).SingleOrDefaultAsync() : null;
}
