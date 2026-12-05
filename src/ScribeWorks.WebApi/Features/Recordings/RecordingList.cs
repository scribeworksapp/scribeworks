using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Data;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Recordings;

// The recordings list: the caller's own rows and, for owner=others|all, what is shared with them.
public interface IRecordingList
{
    // owner is mine (the default), others or all; anything else is 400 bad_owner.
    Task<RecordingsPageView> ListAsync(string? query, string? source, string? owner);
}

[RegisterPerRequest(For = typeof(IRecordingList))]
public class RecordingList(AppDbContext db, ICurrentUser currentUser, TimeProvider clock) : IRecordingList
{
    public async Task<RecordingsPageView> ListAsync(string? query, string? source, string? owner)
    {
        var filter = OwnerFilter.Parse(owner);
        var userId = currentUser.Id ?? throw new InvalidOperationException("A recording is always reached by a signed-in person.");
        var me = await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId);
        SourceKind? kind = string.IsNullOrWhiteSpace(source) ? null : SourceKinds.Parse(source);
        var needle = string.IsNullOrWhiteSpace(query) ? null : $"%{EscapeLike(query.Trim())}%";
        var now = clock.GetUtcNow();

        var mine = db.Recordings.AsNoTracking().Where(r => r.UserId == userId && r.DeletedAt == null);
        // Others' rows: an unrevoked, unhidden share for the caller on a recording that is not deleted. A server-wide link
        // gives a row only once the caller has opened it, because opening is what makes the share row (D19).
        var shared = from s in db.RecordingShares.AsNoTracking()
                     where s.UserId == userId && s.RevokedAt == null && s.HiddenAt == null
                     join r in db.Recordings.AsNoTracking() on s.RecordingId equals r.Id
                     where r.DeletedAt == null && r.UserId != userId
                     join u in db.Users.AsNoTracking() on r.UserId equals u.Id
                     select new { Recording = r, Share = s, OwnerName = u.Name, OwnerPhotoUrl = u.PhotoUrl };

        var ownCounts = await mine.GroupBy(r => r.SourceKind).Select(g => new KindCount(g.Key, g.Count())).ToListAsync();
        var sharedCounts = await shared.GroupBy(x => x.Recording.SourceKind).Select(g => new KindCount(g.Key, g.Count())).ToListAsync();
        var ownTotal = ownCounts.Sum(g => g.Count);
        var sharedTotal = sharedCounts.Sum(g => g.Count);

        var entries = new List<(DateTimeOffset RecordedAt, Recording Recording, RecordingRow Row)>();
        if (filter != OwnerFilter.OTHERS)
        {
            var own = mine;
            own = kind == null ? own : own.Where(r => r.SourceKind == kind);
            own = needle == null ? own : own.Where(r => EF.Functions.Like(r.Title, needle, "\\"));
            var ownRows = await own.OrderByDescending(r => r.RecordedAt).ToListAsync();
            var ids = ownRows.Select(r => r.Id).ToList();
            var personShares = (await db.RecordingShares.AsNoTracking()
                    .Where(s => ids.Contains(s.RecordingId) && s.Via == ShareVia.Person && s.RevokedAt == null)
                    .GroupBy(s => s.RecordingId).Select(g => new { Id = g.Key, Count = g.Count() }).ToListAsync())
                .ToDictionary(g => g.Id, g => g.Count);
            entries.AddRange(ownRows.Select(r => (r.RecordedAt, r, OwnRow(r, me, personShares.GetValueOrDefault(r.Id)))));
        }

        if (filter != OwnerFilter.MINE)
        {
            var others = shared;
            others = kind == null ? others : others.Where(x => x.Recording.SourceKind == kind);
            others = needle == null ? others : others.Where(x => EF.Functions.Like(x.Recording.Title, needle, "\\"));
            entries.AddRange((await others.OrderByDescending(x => x.Recording.RecordedAt).ToListAsync()).Select(x => (x.Recording.RecordedAt, x.Recording, OtherRow(new SharedEntry(x.Recording, x.Share, x.OwnerName, x.OwnerPhotoUrl), now))));
        }

        // Each side is sorted in SQL; the merge of the two is sorted again here.
        var ordered = entries.OrderByDescending(e => e.RecordedAt).ToList();
        var inScope = filter switch
        {
            OwnerFilter.MINE => ownCounts,
            OwnerFilter.OTHERS => sharedCounts,
            _ => ownCounts.Concat(sharedCounts).ToList(),
        };
        var sources = inScope.GroupBy(c => c.Kind).Select(g => new KindCount(g.Key, g.Sum(c => c.Count)))
            .OrderByDescending(g => g.Count).ThenBy(g => g.Kind)
            .Select(g => new SourceCount(RecordingLabels.Kind(g.Kind), RecordingLabels.Source(g.Kind), g.Count))
            .ToList();
        return new RecordingsPageView(
            ordered.Select(e => e.Row).ToList(),
            sources,
            ordered.Count,
            ordered.Sum(e => e.Recording.DurationMs),
            ownTotal + sharedTotal == 0,
            filter,
            new OwnerCounts(ownTotal, sharedTotal, ownTotal + sharedTotal));
    }

    private static RecordingRow OwnRow(Recording r, User me, int personShares) => RowOf(
        r, r.PhoneName, me.Name, me.PhotoUrl, "owner", SharingLabels.For(r.LinkScope, personShares), null);

    private static RecordingRow OtherRow(SharedEntry x, DateTimeOffset now) => x.Share.Via == ShareVia.Link
        ? RowOf(x.Recording, null, x.OwnerName, x.OwnerPhotoUrl, "link", null, SharingLabels.LinkOpened(x.Share.LastOpenedAt ?? x.Share.CreatedAt, now))
        : RowOf(x.Recording, null, x.OwnerName, x.OwnerPhotoUrl, "view", null, SharingLabels.WithYou(x.Share.CreatedAt, now));

    private static RecordingRow RowOf(Recording r, string? phoneName, string ownerName, string? ownerPhotoUrl, string access, string? sharingLabel, string? sharedLabel) => new(
        r.Id,
        r.Title,
        RecordingLabels.Kind(r.SourceKind),
        RecordingLabels.Source(r.SourceKind),
        RecordingLabels.Moment(r.RecordedAt, r.RecordedOffset),
        RecordingLabels.Length(r.DurationMs),
        r.Words,
        phoneName,
        r.AudioBlobKey != null,
        ownerName,
        ownerPhotoUrl,
        access,
        sharingLabel,
        sharedLabel);

    private static string EscapeLike(string text) => text.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");

    private sealed record SharedEntry(Recording Recording, RecordingShare Share, string OwnerName, string? OwnerPhotoUrl);

    private sealed record KindCount(SourceKind Kind, int Count);
}
