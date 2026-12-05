using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Recordings;

// The one rule for who may read a recording (C4). RecordingService (read, audio, transcript, hide) and nothing else calls it.
public interface IRecordingAccess
{
    // The recording for its owner or a viewer (recording the visit); 404 for anyone else and for a deleted recording.
    Task<RecordingRead> ForReadAsync(Guid id);

    // A viewer's "Remove from my list"; 404 for the owner and for a stranger.
    Task HideAsync(Guid id);
}

[RegisterPerRequest(For = typeof(IRecordingAccess))]
public class RecordingAccess(AppDbContext db, ICurrentUser currentUser, TimeProvider clock) : IRecordingAccess
{
    public async Task<RecordingRead> ForReadAsync(Guid id)
    {
        var userId = CallerId();
        var recording = await db.Recordings.AsNoTracking().SingleOrDefaultAsync(r => r.Id == id && r.DeletedAt == null)
            ?? throw new NotFoundException("not_found");
        if (recording.UserId == userId)
        {
            return new RecordingRead(recording, IsOwner: true);
        }

        // A viewer holds an unrevoked share, or the recording's link is server-wide. The owner's state is not checked (D21).
        var share = await db.RecordingShares.SingleOrDefaultAsync(s => s.RecordingId == id && s.UserId == userId);
        var viaShare = share is { RevokedAt: null };
        if (!viaShare && recording.LinkScope != LinkScope.Server)
        {
            throw new NotFoundException("not_found");
        }

        var now = clock.GetUtcNow();
        if (share == null)
        {
            db.RecordingShares.Add(new RecordingShare { Id = Guid.NewGuid(), RecordingId = id, UserId = userId, Via = ShareVia.Link, CreatedAt = now, LastOpenedAt = now });
        }
        else if (viaShare)
        {
            share.LastOpenedAt = now;
            share.HiddenAt = null;
        }
        else if (share.Via == ShareVia.Link)
        {
            share.RevokedAt = null;
            share.CreatedAt = now;
            share.LastOpenedAt = now;
            share.HiddenAt = null;
        }

        await db.SaveChangesAsync();
        return new RecordingRead(recording, IsOwner: false);
    }

    public async Task HideAsync(Guid id)
    {
        var userId = CallerId();
        var share = await db.RecordingShares.SingleOrDefaultAsync(s => s.RecordingId == id && s.UserId == userId && s.RevokedAt == null
                && db.Recordings.Any(r => r.Id == id && r.DeletedAt == null && r.UserId != userId))
            ?? throw new NotFoundException("not_found");
        share.HiddenAt = clock.GetUtcNow();
        await db.SaveChangesAsync();
    }

    private Guid CallerId() => currentUser.Id ?? throw new InvalidOperationException("A recording is always reached by a signed-in person.");
}
