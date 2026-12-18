using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Tags.Contracts;
using ScribeWorks.WebApi.Features.Tags.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Tags;

public interface ITagsService
{
    Task<TagsPageView> GetPageAsync();

    Task<TagRowView> AddAsync(CheckedTag tag);

    Task<TagRowView> UpdateAsync(Guid id, CheckedTag tag);

    Task DeleteAsync(Guid id);
}

[RegisterPerRequest(For = typeof(ITagsService))]
public sealed class TagsService(AppDbContext db, ICurrentUser currentUser, TimeProvider clock, TagGuards guards) : ITagsService
{
    private Guid UserId => currentUser.Id ?? throw new UnauthorizedException("Sign in first.");

    public async Task<TagsPageView> GetPageAsync()
    {
        var userId = UserId;
        var tags = await db.Tags.AsNoTracking().Where(t => t.UserId == userId && t.DeletedAt == null).ToListAsync();
        // Sorted here, not in SQL: Postgres collations order punctuation differently from SQLite.
        tags = [.. tags.OrderBy(t => t.NameKey, StringComparer.Ordinal).ThenBy(t => t.Id)];
        var counts = await CountsAsync(tags.Select(t => t.Id).ToList());
        var rows = tags.Select(t => RowOf(t, counts.GetValueOrDefault(t.Id))).ToList();
        return new TagsPageView(rows, $"{rows.Count} of {Tag.MAX_PER_PERSON} tags", rows.Count >= Tag.MAX_PER_PERSON ? TagGuards.FullMessage : null);
    }

    public async Task<TagRowView> AddAsync(CheckedTag tag)
    {
        var now = clock.GetUtcNow();
        var row = new Tag { Id = Guid.NewGuid(), UserId = UserId, Name = tag.Name, NameKey = tag.NameKey, Description = tag.Description, Colour = tag.Colour, CreatedAt = now, UpdatedAt = now };
        db.Tags.Add(row);
        await SaveAsync(tag.Name);
        return RowOf(row, 0);
    }

    public async Task<TagRowView> UpdateAsync(Guid id, CheckedTag tag)
    {
        var row = await guards.OwnAsync(id);
        row.Name = tag.Name;
        row.NameKey = tag.NameKey;
        row.Description = tag.Description;
        row.Colour = tag.Colour;
        row.UpdatedAt = clock.GetUtcNow();
        await SaveAsync(tag.Name);
        return RowOf(row, (await CountsAsync([id])).GetValueOrDefault(id));
    }

    public async Task DeleteAsync(Guid id)
    {
        var row = await guards.OwnAsync(id);
        var now = clock.GetUtcNow();
        row.DeletedAt = now;
        row.UpdatedAt = now;
        await db.SaveChangesAsync();
    }

    // The unique index decides a name that two requests take at once.
    private async Task SaveAsync(string name)
    {
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException e) when (e.IsUniqueViolation())
        {
            throw TagGuards.NameTaken(await ExistingSpellingAsync(name));
        }
    }

    // The name as the tag that won the race spells it; the request's own when it can't be found.
    private async Task<string> ExistingSpellingAsync(string name)
    {
        var userId = UserId;
        var key = TagText.KeyOf(name);
        return await db.Tags.AsNoTracking().Where(t => t.UserId == userId && t.NameKey == key && t.DeletedAt == null).Select(t => t.Name).FirstOrDefaultAsync() ?? name;
    }

    private async Task<Dictionary<Guid, int>> CountsAsync(List<Guid> tagIds)
    {
        var userId = UserId;
        return await db.RecordingTags.AsNoTracking()
            .Where(rt => rt.RemovedAt == null && tagIds.Contains(rt.TagId))
            .Join(db.Recordings.Where(r => r.UserId == userId && r.DeletedAt == null), rt => rt.RecordingId, r => r.Id, (rt, _) => rt.TagId)
            .GroupBy(tagId => tagId)
            .Select(g => new { TagId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.TagId, g => g.Count);
    }

    private static TagRowView RowOf(Tag t, int recordings) => new(t.Id, t.Name, t.Description, t.Colour, recordings);
}
