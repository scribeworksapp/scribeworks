using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Tags.Data;

namespace ScribeWorks.WebApi.Features.Summaries.Pipeline;

// C6: after a summary, the recording's tags become exactly the ones the model chose. A tag that isn't chosen gets RemovedAt and
// RemovedBy = Model, whoever added it; a tag chosen and not there is added by the model; a tag that stays keeps its row. A tag
// that was deleted while the model wrote is skipped. No row is deleted. The changes are tracked, not saved: the caller saves them
// together with the new version.
internal static class SummaryTags
{
    public static async Task ReplaceAsync(AppDbContext db, Guid recordingId, Guid ownerId, IReadOnlyList<Guid> chosen, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var liveTagIds = await db.Tags.AsNoTracking()
            .Where(t => t.UserId == ownerId && t.DeletedAt == null)
            .Select(t => t.Id)
            .ToListAsync(cancellationToken);
        var live = chosen.Distinct().Where(liveTagIds.Contains).ToList();
        var rows = await db.RecordingTags
            .Where(rt => rt.RecordingId == recordingId && rt.RemovedAt == null)
            .ToListAsync(cancellationToken);

        foreach (var row in rows.Where(r => liveTagIds.Contains(r.TagId) && !live.Contains(r.TagId)))
        {
            row.RemovedAt = now;
            row.RemovedBy = TagActor.Model;
        }

        foreach (var tagId in live.Where(id => rows.All(r => r.TagId != id)))
        {
            db.RecordingTags.Add(new RecordingTag { Id = Guid.NewGuid(), RecordingId = recordingId, TagId = tagId, AddedAt = now, AddedBy = TagActor.Model });
        }
    }

    // Drops every tracked tag row, not only the added ones: EF would otherwise give back its old copies of the others.
    public static void Forget(AppDbContext db)
    {
        foreach (var entry in db.ChangeTracker.Entries<RecordingTag>().ToList())
        {
            entry.State = EntityState.Detached;
        }
    }
}
