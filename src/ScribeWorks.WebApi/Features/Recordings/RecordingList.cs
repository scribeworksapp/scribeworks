using System.Linq.Expressions;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Data;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Features.Summaries.Contracts;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Tags;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Recordings;

// The recordings list: the caller's own rows and, for owner=others|all, what is shared with them.
public interface IRecordingList
{
    // owner is mine (the default), others or all; anything else is 400 bad_owner.
    // summary is any (or empty), has, none or failed: has is a current summary text with no failure, failed is a failed job,
    // none is everything else (no row, or a first job still waiting). q also matches the current summary text.
    // tag is the id of one of the caller's live tags: only the caller's own recordings that have it come back, and rows shared with
    // them are left out. An id that is not one of theirs, is deleted or is not an id is ignored. With owner=others it is ignored too.
    Task<RecordingsPageView> ListAsync(string? query, string? source, string? owner, string? summary, string? tag);
}

[RegisterPerRequest(For = typeof(IRecordingList))]
public class RecordingList(AppDbContext db, ICurrentUser currentUser, TimeProvider clock, ISummaryViews summaryViews, IRecordingTags recordingTags) : IRecordingList
{
    public async Task<RecordingsPageView> ListAsync(string? query, string? source, string? owner, string? summary, string? tag)
    {
        var filter = OwnerFilter.Parse(owner);
        var userId = currentUser.Id ?? throw new InvalidOperationException("A recording is always reached by a signed-in person.");
        var me = await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId);
        SourceKind? kind = string.IsNullOrWhiteSpace(source) ? null : SourceKinds.Parse(source);
        var needle = string.IsNullOrWhiteSpace(query) ? null : $"%{EscapeLike(query.Trim())}%";
        var bySummary = SummaryFilter(summary);
        var useILike = db.Database.IsNpgsql();
        var now = clock.GetUtcNow();
        var tagId = filter == OwnerFilter.OTHERS ? null : await LiveTagIdAsync(userId, tag);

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
            own = needle == null ? own : own.Where(Matches(needle, useILike));
            own = bySummary == null ? own : own.Where(bySummary);
            own = tagId is not { } wanted ? own : own.Where(r => db.RecordingTags.Any(t => t.RecordingId == r.Id && t.TagId == wanted && t.RemovedAt == null));
            var ownRows = await own.OrderByDescending(r => r.RecordedAt).ToListAsync();
            var ids = ownRows.Select(r => r.Id).ToList();
            var personShares = (await db.RecordingShares.AsNoTracking()
                    .Where(s => ids.Contains(s.RecordingId) && s.Via == ShareVia.Person && s.RevokedAt == null)
                    .GroupBy(s => s.RecordingId).Select(g => new { Id = g.Key, Count = g.Count() }).ToListAsync())
                .ToDictionary(g => g.Id, g => g.Count);
            var summaries = await summaryViews.RowSummariesAsync(ids);
            var tags = await recordingTags.ForAsync(ids);
            entries.AddRange(ownRows.Select(r => (r.RecordedAt, r, OwnRow(r, me, personShares.GetValueOrDefault(r.Id), summaries[r.Id], tags[r.Id]))));
        }

        if (filter != OwnerFilter.MINE && tagId == null)
        {
            var others = shared;
            others = kind == null ? others : others.Where(x => x.Recording.SourceKind == kind);
            others = needle == null
                ? others
                : others.Where(x => db.Recordings.Where(Matches(needle, useILike)).Select(r => r.Id).Contains(x.Recording.Id));
            others = bySummary == null ? others : others.Where(x => db.Recordings.Where(bySummary).Select(r => r.Id).Contains(x.Recording.Id));
            var otherRows = await others.OrderByDescending(x => x.Recording.RecordedAt).ToListAsync();
            var summaries = await summaryViews.RowSummariesAsync(otherRows.Select(x => x.Recording.Id).ToList());
            entries.AddRange(otherRows.Select(x => (x.Recording.RecordedAt, x.Recording, OtherRow(new SharedEntry(x.Recording, x.Share, x.OwnerName, x.OwnerPhotoUrl), now, summaries[x.Recording.Id]))));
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

    // The id of one of the caller's live tags, or null when none was asked for or the text is not one of them.
    private async Task<Guid?> LiveTagIdAsync(Guid userId, string? tag)
        => Guid.TryParse(tag, out var id) && await db.Tags.AsNoTracking().AnyAsync(t => t.Id == id && t.UserId == userId && t.DeletedAt == null)
            ? id
            : null;

    private static RecordingRow OwnRow(Recording r, User me, int personShares, SummaryRowView summary, IReadOnlyList<TagView> tags) => RowOf(
        r, r.PhoneName, me.Name, me.PhotoUrl, "owner", SharingLabels.For(r.LinkScope, personShares), null, summary, tags);

    private static RecordingRow OtherRow(SharedEntry x, DateTimeOffset now, SummaryRowView summary) => x.Share.Via == ShareVia.Link
        ? RowOf(x.Recording, null, x.OwnerName, x.OwnerPhotoUrl, "link", null, SharingLabels.LinkOpened(x.Share.CreatedAt, now), summary, null)
        : RowOf(x.Recording, null, x.OwnerName, x.OwnerPhotoUrl, "view", null, SharingLabels.WithYou(x.Share.CreatedAt, now), summary, null);

    private static RecordingRow RowOf(Recording r, string? phoneName, string ownerName, string? ownerPhotoUrl, string access, string? sharingLabel, string? sharedLabel, SummaryRowView summary, IReadOnlyList<TagView>? tags) => new(
        r.Id,
        r.Title,
        RecordingLabels.Kind(r.SourceKind),
        RecordingLabels.Source(r.SourceKind),
        RecordingLabels.Moment(r.RecordedAt, r.RecordedOffset),
        RecordingLabels.Length(r.DurationMs),
        r.Words,
        phoneName,
        r.StartedFrom == RecordingStartedFrom.LockScreen,
        r.AudioBlobKey != null,
        ownerName,
        ownerPhotoUrl,
        access,
        sharingLabel,
        sharedLabel,
        summary,
        tags);

    private Expression<Func<Recording, bool>> Matches(string needle, bool useILike)
        => r => (useILike ? EF.Functions.ILike(r.Title, needle, "\\") : EF.Functions.Like(r.Title, needle, "\\"))
            || db.Summaries.Any(s => s.RecordingId == r.Id
                && db.SummaryVersions.Any(v => v.RecordingId == r.Id && v.Number == s.CurrentVersionNumber
                    && (useILike ? EF.Functions.ILike(v.Markdown, needle, "\\") : EF.Functions.Like(v.Markdown, needle, "\\"))));

    private Expression<Func<Recording, bool>>? SummaryFilter(string? filter)
    {
        var failed = db.Summaries.Where(s => s.State == SummaryState.Failed).Select(s => s.RecordingId);
        var has = db.Summaries.Where(s => s.State != SummaryState.Failed && s.CurrentVersionNumber != null).Select(s => s.RecordingId);
        return filter?.Trim().ToLowerInvariant() switch
        {
            null or "" or "any" => null,
            "has" => r => has.Contains(r.Id),
            "failed" => r => failed.Contains(r.Id),
            "none" => r => !has.Contains(r.Id) && !failed.Contains(r.Id),
            _ => throw new BadRequestException($"Unknown summary filter '{filter}'."),
        };
    }

    private static string EscapeLike(string text) => text.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");

    private sealed record SharedEntry(Recording Recording, RecordingShare Share, string OwnerName, string? OwnerPhotoUrl);

    private sealed record KindCount(SourceKind Kind, int Count);
}
