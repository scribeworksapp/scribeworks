using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Speakers;

[RegisterPerRequest(For = typeof(ISpeakerUnmatching))]
public sealed class SpeakerUnmatching(
    AppDbContext db,
    ICurrentUser currentUser,
    IRecordingAccess access,
    ILiveEvents live,
    TimeProvider clock,
    ILogger<SpeakerUnmatching> logger) : ISpeakerUnmatching
{
    public async Task UnmatchAsync(Guid recordingId, Guid speakerId)
    {
        var userId = currentUser.Id ?? throw new InvalidOperationException("A recording is always reached by a signed-in person.");
        var recording = await db.Recordings.SingleOrDefaultAsync(r => r.Id == recordingId && r.DeletedAt == null)
            ?? throw new NotFoundException("Recording not found.");
        var speaker = await db.Speakers.SingleOrDefaultAsync(s => s.Id == speakerId && s.RecordingId == recordingId && s.MergedIntoId == null && s.RemovedAt == null);
        if (speaker?.VoiceUserId is not { } colleagueId || speaker.VoiceMatch != VoiceMatch.Matched)
        {
            throw new NotFoundException("Speaker not found.");
        }

        var byOwner = recording.UserId == userId;
        if (!byOwner && colleagueId != userId)
        {
            throw new NotFoundException("Speaker not found.");
        }

        // Opening is checked after the match and the caller, because it records a visit.
        if (!byOwner)
        {
            await access.ForReadAsync(recordingId);
        }

        if (recording.SpeakersState is SpeakersState.Queued or SpeakersState.Running)
        {
            throw new ConflictException(SpeakerGuard.BUSY);
        }

        speaker.Name = null;
        speaker.ClearVoice();
        if (!await db.VoiceDeclines.AnyAsync(d => d.RecordingId == recordingId && d.UserId == colleagueId))
        {
            db.VoiceDeclines.Add(new VoiceDecline { Id = Guid.NewGuid(), RecordingId = recordingId, UserId = colleagueId, At = clock.GetUtcNow() });
        }

        await db.SaveChangesAsync();
        if (!byOwner)
        {
            await TellOwnerAsync(recording);
        }
    }

    // Best effort, like every live send: the owner's open screens re-read the recording.
    private async Task TellOwnerAsync(Recording recording)
    {
        try
        {
            await live.ToPersonAsync(recording.UserId, new RecordingChanged(recording.Id));
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Could not send the live event for the unmatching in recording {RecordingId}", recording.Id);
        }
    }
}
