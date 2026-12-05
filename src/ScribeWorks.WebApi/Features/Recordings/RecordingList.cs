using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Recordings;

// The recordings list: the caller's own rows and, for owner=others|all, what is shared with them.
public interface IRecordingList
{
    // owner is mine (the default), others or all; anything else is 400 bad_owner.
    Task<RecordingsPageView> ListAsync(string? query, string? source, string? owner);
}

#pragma warning disable S1135
// TODO: replace the placeholder: list recordings shared with the caller for owner=others and owner=all, and count them.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(IRecordingList))]
public class RecordingList(AppDbContext db, ICurrentUser currentUser) : IRecordingList
{
    public async Task<RecordingsPageView> ListAsync(string? query, string? source, string? owner)
    {
        var filter = OwnerFilter.Parse(owner);
        var userId = currentUser.Id ?? throw new InvalidOperationException("A recording is always reached by a signed-in person.");
        var me = await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId);
        var mine = db.Recordings.AsNoTracking().Where(r => r.UserId == userId && r.DeletedAt == null);
        var filtered = mine;
        if (!string.IsNullOrWhiteSpace(source))
        {
            var kind = SourceKinds.Parse(source);
            filtered = filtered.Where(r => r.SourceKind == kind);
        }
        if (!string.IsNullOrWhiteSpace(query))
        {
            var needle = query.Trim();
            filtered = filtered.Where(r => EF.Functions.Like(r.Title, $"%{EscapeLike(needle)}%", "\\"));
        }

        var recordings = await filtered.OrderByDescending(r => r.RecordedAt).ToListAsync();
        var rows = recordings.Select(r => RowOf(r, me.Name, me.PhotoUrl)).ToList();
        var totalDurationMs = recordings.Sum(r => r.DurationMs);
        var counts = await mine.GroupBy(r => r.SourceKind).Select(g => new { Kind = g.Key, Count = g.Count() }).ToListAsync();
        var sources = counts
            .OrderByDescending(g => g.Count).ThenBy(g => g.Kind)
            .Select(g => new SourceCount(RecordingLabels.Kind(g.Kind), RecordingLabels.Source(g.Kind), g.Count))
            .ToList();
        var all = counts.Sum(g => g.Count);
        return new RecordingsPageView(rows, sources, rows.Count, totalDurationMs, counts.Count == 0, filter, new OwnerCounts(all, 0, all));
    }

    private static RecordingRow RowOf(Recording r, string ownerName, string? ownerPhotoUrl) => new(
        r.Id,
        r.Title,
        RecordingLabels.Kind(r.SourceKind),
        RecordingLabels.Source(r.SourceKind),
        RecordingLabels.Moment(r.RecordedAt, r.RecordedOffset),
        RecordingLabels.Length(r.DurationMs),
        r.Words,
        r.PhoneName,
        r.AudioBlobKey != null,
        ownerName,
        ownerPhotoUrl,
        "owner",
        SharingLabels.For(LinkScope.People, 0),
        null);

    private static string EscapeLike(string text) => text.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
}
