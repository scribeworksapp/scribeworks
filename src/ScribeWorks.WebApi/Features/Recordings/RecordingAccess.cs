using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Recordings;

// The one rule for who may read a recording (C4). ForReadAsync records a visit, so only what a person does with a recording calls it:
// RecordingService, TranscriptExport and SpeakerUnmatching. Code that must not write reads the same rule through OpenableBy.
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
            await AddLinkRowAsync(id, userId, now);
        }
        else
        {
            if (!viaShare)
            {
                // Revoked, but the link is server-wide: the visit makes it an active Link row, whatever it was (D19).
                share.Via = ShareVia.Link;
                share.RevokedAt = null;
                share.CreatedAt = now;
            }

            Visit(share, now);
            await db.SaveChangesAsync();
        }

        return new RecordingRead(recording, IsOwner: false);
    }

    // The same read rule as a query that writes nothing: a live recording the person owns, holds an unrevoked share of, or that has a
    // server-wide link. Hidden shares still open. SharedNamesTests.OpenableBy_WhenCompared_ShouldAgreeWithTheRecordingApiForEveryCase keeps it in step with ForReadAsync.
    public static IQueryable<Recording> OpenableBy(AppDbContext db, Guid userId)
        => db.Recordings.Where(r => r.DeletedAt == null
            && (r.UserId == userId
                || r.LinkScope == LinkScope.Server
                || db.RecordingShares.Any(s => s.RecordingId == r.Id && s.UserId == userId && s.RevokedAt == null)));

    private static void Visit(RecordingShare share, DateTimeOffset now)
    {
        share.LastOpenedAt = now;
        share.HiddenAt = null;
    }

    // Two first opens at once can both insert; the unique (RecordingId, UserId) index refuses the second, which then
    // visits the row the first made.
    private async Task AddLinkRowAsync(Guid id, Guid userId, DateTimeOffset now)
    {
        var added = new RecordingShare { Id = Guid.NewGuid(), RecordingId = id, UserId = userId, Via = ShareVia.Link, CreatedAt = now, LastOpenedAt = now };
        db.RecordingShares.Add(added);
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException e) when (e.IsUniqueViolation())
        {
            db.Entry(added).State = EntityState.Detached;
            var existing = await db.RecordingShares.SingleOrDefaultAsync(s => s.RecordingId == id && s.UserId == userId) ?? throw new InvalidOperationException("The share row could not be added and does not exist.");
            if (existing.RevokedAt != null)
            {
                existing.Via = ShareVia.Link;
                existing.RevokedAt = null;
                existing.CreatedAt = now;
            }

            Visit(existing, now);
            await db.SaveChangesAsync();
        }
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
