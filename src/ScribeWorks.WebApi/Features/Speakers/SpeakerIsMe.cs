using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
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
        await guard.FindEditableAsync(recordingId);
        _ = await db.Speakers.AsNoTracking().SingleOrDefaultAsync(s => s.Id == speakerId && s.RecordingId == recordingId && s.MergedIntoId == null && s.RemovedAt == null)
            ?? throw new NotFoundException("Speaker not found.");

        // Stub: name the speaker as the caller and mark it Confirmed, or mark it Declined, as the request says.
    }
}
