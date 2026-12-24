using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Tags.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Tags;

// The owner's hand changes to a recording's tags. Both calls are idempotent.
public interface IRecordingTagChanges
{
    Task PutOnAsync(Guid recordingId, Guid tagId);

    Task TakeOffAsync(Guid recordingId, Guid tagId);
}

[RegisterPerRequest(For = typeof(IRecordingTagChanges))]
public sealed class RecordingTagChanges(AppDbContext db, ICurrentUser currentUser, TimeProvider clock, TagGuards guards, ILiveEvents live, ILogger<RecordingTagChanges> logger)
    : IRecordingTagChanges
{
    public async Task PutOnAsync(Guid recordingId, Guid tagId)
    {
        var ownerId = await OwnRecordingAsync(recordingId);
        await guards.OwnAsync(tagId);
        if (await db.RecordingTags.AnyAsync(rt => rt.RecordingId == recordingId && rt.TagId == tagId && rt.RemovedAt == null))
        {
            return;
        }

        db.RecordingTags.Add(new RecordingTag { Id = Guid.NewGuid(), RecordingId = recordingId, TagId = tagId, AddedAt = clock.GetUtcNow(), AddedBy = TagActor.Person });
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException e) when (e.IsUniqueViolation())
        {
            // Another request put it on first: the tag is on, which is what was asked.
            return;
        }

        await SendLiveAsync(ownerId, recordingId);
    }

    public async Task TakeOffAsync(Guid recordingId, Guid tagId)
    {
        var ownerId = await OwnRecordingAsync(recordingId);
        await guards.OwnAsync(tagId);
        var row = await db.RecordingTags.SingleOrDefaultAsync(rt => rt.RecordingId == recordingId && rt.TagId == tagId && rt.RemovedAt == null);
        if (row == null)
        {
            return;
        }

        row.RemovedAt = clock.GetUtcNow();
        row.RemovedBy = TagActor.Person;
        await db.SaveChangesAsync();
        await SendLiveAsync(ownerId, recordingId);
    }

    private async Task<Guid> OwnRecordingAsync(Guid recordingId)
    {
        var userId = currentUser.Id;
        var found = await db.Recordings.AsNoTracking().AnyAsync(r => r.Id == recordingId && r.UserId == userId && r.DeletedAt == null);
        return found && userId != null ? userId.Value : throw new NotFoundException("not_found");
    }

    private async Task SendLiveAsync(Guid ownerId, Guid recordingId)
    {
        try
        {
            await live.ToPersonAsync(ownerId, new RecordingChanged(recordingId));
        }
        catch (Exception e)
        {
            logger.LogWarning(e, "Could not send a live event for recording owner {UserId}", ownerId);
        }
    }
}
