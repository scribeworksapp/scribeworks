using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// The tools' read side over the agent person's recordings. Every query filters on the person's own UserId and leaves out
// deleted rows (D4, D28), so someone else's recording, a shared one, a deleted one and an unknown id are all the same
// answer: No recording with that id. Nothing here opens a recording through IRecordingAccess, which would write a share row.
public interface IAgentRecordings
{
    // The person's recording with this id, or a NotFoundException saying NO_RECORDING.
    Task<Recording> OwnAsync(string id);

    // The person's recordings, newest first, recorded on or after from and on or before to (days in each recording's own
    // offset), from this source when given. One more than take comes back when there is a next page.
    // With tagId, only the recordings that have that live tag on them (the filter is part of the query, so pages stay full).
    Task<IReadOnlyList<Recording>> ListAsync(DateOnly? from, DateOnly? to, SourceKind? source, int skip, int take, Guid? tagId = null);

    // The person's live tags, hand-only ones too, sorted by name.
    Task<IReadOnlyList<AgentTag>> TagsAsync();

    // The recording's lines that start in [fromMs, toMs), in order.
    Task<IReadOnlyList<RecordingSegment>> SegmentsAsync(Guid recordingId, long fromMs, long toMs);

    // Whether any line starts at or after fromMs (and before toMs, when given).
    Task<bool> AnySegmentAsync(Guid recordingId, long fromMs, long? toMs);

    // The stored clean text of these raw lines, keyed by the raw line's index, or null when the recording has no stored clean
    // text (its clean-up never succeeded). A line with no clean row is missing from the result.
    Task<IReadOnlyDictionary<int, string>?> CleanTextAsync(Guid recordingId, IReadOnlyCollection<int> indexes);

    // Whether the person has any recording at all.
    Task<bool> AnyAsync();
}

// One of the person's own tags, as the tools name it.
public sealed record AgentTag(Guid Id, string Name);

[RegisterPerRequest(For = typeof(IAgentRecordings))]
public sealed class AgentRecordings(AppDbContext db, ICurrentUser currentUser) : IAgentRecordings
{
    private static readonly TimeSpan MAX_OFFSET = TimeSpan.FromHours(14);

    public async Task<Recording> OwnAsync(string id)
    {
        if (!Guid.TryParse(id, out var recordingId))
        {
            throw new NotFoundException(McpToolErrors.NO_RECORDING);
        }

        return await Scoped().SingleOrDefaultAsync(r => r.Id == recordingId)
            ?? throw new NotFoundException(McpToolErrors.NO_RECORDING);
    }

    public async Task<IReadOnlyList<Recording>> ListAsync(DateOnly? from, DateOnly? to, SourceKind? source, int skip, int take, Guid? tagId = null)
    {
        var rows = Scoped();
        rows = source == null ? rows : rows.Where(r => r.SourceKind == source);
        rows = tagId is not { } wanted ? rows : rows.Where(r => db.RecordingTags.Any(t => t.RecordingId == r.Id && t.TagId == wanted && t.RemovedAt == null
            && db.Tags.Any(g => g.Id == t.TagId && g.DeletedAt == null)));
        // A recording's day is the one it was made in, which depends on the offset it was recorded in (at most 14 hours
        // either way). The query narrows by that widest window and the exact day check runs on the few rows it leaves, so
        // only ids and dates are loaded and then only the page's rows in full.
        if (from is { } first)
        {
            var earliest = new DateTimeOffset(first.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero) - MAX_OFFSET;
            rows = rows.Where(r => r.RecordedAt >= earliest);
        }
        if (to is { } last)
        {
            var before = new DateTimeOffset(last.AddDays(1).ToDateTime(TimeOnly.MinValue), TimeSpan.Zero) + MAX_OFFSET;
            rows = rows.Where(r => r.RecordedAt < before);
        }
        var keys = (await rows.OrderByDescending(r => r.RecordedAt).ThenBy(r => r.Id)
                .Select(r => new { r.Id, r.RecordedAt, r.RecordedOffsetMinutes }).ToListAsync())
            .Where(r => InRange(DayOf(r.RecordedAt, r.RecordedOffsetMinutes), from, to))
            .Skip(skip).Take(take).Select(r => r.Id).ToList();
        var found = await Scoped().Where(r => keys.Contains(r.Id)).ToDictionaryAsync(r => r.Id);
        return keys.Select(id => found[id]).ToList();
    }

    public async Task<IReadOnlyList<RecordingSegment>> SegmentsAsync(Guid recordingId, long fromMs, long toMs)
        => await db.RecordingSegments.AsNoTracking()
            .Where(s => s.RecordingId == recordingId && s.StartMs >= fromMs && s.StartMs < toMs)
            .OrderBy(s => s.StartMs).ThenBy(s => s.Index)
            .ToListAsync();

    public Task<bool> AnySegmentAsync(Guid recordingId, long fromMs, long? toMs)
        => db.RecordingSegments.AsNoTracking()
            .AnyAsync(s => s.RecordingId == recordingId && s.StartMs >= fromMs && (toMs == null || s.StartMs < toMs));

    public async Task<IReadOnlyDictionary<int, string>?> CleanTextAsync(Guid recordingId, IReadOnlyCollection<int> indexes)
    {
        var cleaned = await db.CleanTranscripts.AsNoTracking().AnyAsync(t => t.RecordingId == recordingId && t.Mode != null);
        if (!cleaned)
        {
            return null;
        }

        return await db.CleanSegments.AsNoTracking()
            .Where(c => c.RecordingId == recordingId && indexes.Contains(c.Index))
            .ToDictionaryAsync(c => c.Index, c => c.Text);
    }

    public async Task<IReadOnlyList<AgentTag>> TagsAsync()
    {
        var userId = currentUser.Id ?? throw new InvalidOperationException("A tool always runs for a signed-in person.");
        var rows = await db.Tags.AsNoTracking().Where(t => t.UserId == userId && t.DeletedAt == null)
            .Select(t => new { t.Id, t.Name, t.NameKey }).ToListAsync();
        return [.. rows.OrderBy(t => t.NameKey, StringComparer.Ordinal).ThenBy(t => t.Id).Select(t => new AgentTag(t.Id, t.Name))];
    }

    public Task<bool> AnyAsync() => Scoped().AnyAsync();

    private IQueryable<Recording> Scoped()
    {
        var userId = currentUser.Id ?? throw new InvalidOperationException("A tool always runs for a signed-in person.");
        return db.Recordings.AsNoTracking().Where(r => r.UserId == userId && r.DeletedAt == null);
    }

    private static DateOnly DayOf(DateTimeOffset recordedAt, int offsetMinutes)
        => DateOnly.FromDateTime(recordedAt.ToOffset(TimeSpan.FromMinutes(offsetMinutes)).DateTime);

    private static bool InRange(DateOnly day, DateOnly? from, DateOnly? to)
        => (from == null || day >= from) && (to == null || day <= to);
}
