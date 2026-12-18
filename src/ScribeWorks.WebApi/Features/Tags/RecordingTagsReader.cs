using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Features.Tags;

[RegisterPerRequest(For = typeof(IRecordingTags))]
public sealed class RecordingTagsReader(AppDbContext db) : IRecordingTags
{
    public async Task<IReadOnlyDictionary<Guid, IReadOnlyList<TagView>>> ForAsync(IReadOnlyCollection<Guid> recordingIds, CancellationToken ct = default)
    {
        var ids = recordingIds.Distinct().ToList();
        var rows = ids.Count == 0
            ? []
            : await db.RecordingTags.AsNoTracking()
                .Where(rt => rt.RemovedAt == null && ids.Contains(rt.RecordingId))
                .Join(db.Tags.Where(t => t.DeletedAt == null), rt => rt.TagId, t => t.Id, (rt, t) => new { rt.RecordingId, t.Id, t.Name, t.NameKey, t.Colour })
                .OrderBy(r => r.NameKey)
                .ThenBy(r => r.Id)
                .ToListAsync(ct);
        var byRecording = rows.ToLookup(r => r.RecordingId);
        return ids.ToDictionary(id => id, id => (IReadOnlyList<TagView>)[.. byRecording[id].Select(r => new TagView(r.Id, r.Name, r.Colour))]);
    }

    public async Task<IReadOnlyList<TagOption>> OfferedAsync(Guid userId, CancellationToken ct = default)
        => await db.Tags.AsNoTracking()
            .Where(t => t.UserId == userId && t.DeletedAt == null && t.Description != "")
            .OrderBy(t => t.NameKey)
            .Select(t => new TagOption(t.Id, t.Name, t.Description))
            .ToListAsync(ct);
}
