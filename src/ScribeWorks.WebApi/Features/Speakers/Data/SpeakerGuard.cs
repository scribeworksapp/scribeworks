using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Speakers.Data;

// The first line of every speaker command: the caller's own, not-deleted recording, tracked so the command can change it.
public interface ISpeakerGuard
{
    // 404 for someone else's or a deleted recording; 409 speakers_busy while speakers are queued or running.
    Task<Recording> FindEditableAsync(Guid recordingId);

    // The same without the busy check.
    Task<Recording> FindAsync(Guid recordingId);
}

[RegisterPerRequest(For = typeof(ISpeakerGuard))]
public class SpeakerGuard(AppDbContext db, ICurrentUser currentUser) : ISpeakerGuard
{
    public const string BUSY = "speakers_busy";

    public async Task<Recording> FindEditableAsync(Guid recordingId)
    {
        var recording = await FindAsync(recordingId);
        if (recording.SpeakersState is SpeakersState.Queued or SpeakersState.Running)
        {
            throw new ConflictException(BUSY);
        }

        return recording;
    }

    public async Task<Recording> FindAsync(Guid recordingId)
    {
        var userId = currentUser.Id ?? throw new InvalidOperationException("A recording is always reached by a signed-in person.");
        return await db.Recordings.SingleOrDefaultAsync(r => r.Id == recordingId && r.UserId == userId && r.DeletedAt == null)
            ?? throw new NotFoundException("Recording not found.");
    }
}
