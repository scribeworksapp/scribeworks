using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Speakers;

public interface ISpeakerIsMe
{
    // "Yes, it's me" (true) or "Not me" (false) on a speaker of the caller's own recording. 404 for another person's or a deleted
    // recording and for a speaker that is unknown, merged or removed; 409 speakers_busy while speakers are queued or running.
    Task SetAsync(Guid recordingId, Guid speakerId, bool isMe);
}

[RegisterPerRequest(For = typeof(ISpeakerIsMe))]
public class SpeakerIsMe(ISpeakerGuard guard, AppDbContext db) : ISpeakerIsMe
{
    public async Task SetAsync(Guid recordingId, Guid speakerId, bool isMe)
    {
        var recording = await guard.FindEditableAsync(recordingId);
        var speakers = await db.Speakers.Where(s => s.RecordingId == recordingId && s.MergedIntoId == null && s.RemovedAt == null).ToListAsync();
        var speaker = speakers.SingleOrDefault(s => s.Id == speakerId) ?? throw new NotFoundException("Speaker not found.");

        // Names are written straight to the row, never through SpeakerNaming: only hand renames raise speakers.named (D30).
        if (isMe)
        {
            var ownerName = (await db.Users.AsNoTracking().SingleAsync(u => u.Id == recording.UserId)).Name;
            foreach (var other in speakers.Where(s => s.Id != speakerId && s.VoiceMatch is VoiceMatch.Matched or VoiceMatch.Confirmed))
            {
                if (string.Equals(other.Name?.Trim(), ownerName.Trim(), StringComparison.OrdinalIgnoreCase))
                {
                    other.Name = null;
                }

                Clear(other);
            }

            speaker.Name = ownerName;
            speaker.VoiceMatch = VoiceMatch.Confirmed;
        }
        else
        {
            if (speaker.VoiceMatch == VoiceMatch.Matched)
            {
                speaker.Name = null;
            }

            speaker.VoiceMatch = VoiceMatch.Declined;
        }

        speaker.VoiceScore = null;
        speaker.VoiceModelSha = null;
        await db.SaveChangesAsync();
    }

    private static void Clear(Speaker speaker)
    {
        speaker.VoiceMatch = VoiceMatch.None;
        speaker.VoiceScore = null;
        speaker.VoiceModelSha = null;
    }
}
