using System.Text;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Agents.Search;

// Postgres full-text search mirror of Fts5TranscriptSearch: titles first, then transcript lines by rank.
public sealed class PostgresTranscriptSearch(AppDbContext db, RecordingLinks links) : ITranscriptSearch
{
    private const long TICKS_PER_MINUTE = TimeSpan.TicksPerMinute;

    public async Task<IReadOnlyList<SearchHit>> SearchAsync(Guid userId, string query, DateTimeOffset? from, DateTimeOffset? to, SourceKind? source, int limit)
    {
        var terms = Fts5Query.Terms(query);
        var tsQuery = PostgresTsQuery.Match(query);
        if (tsQuery == null || limit < 1)
        {
            return [];
        }

        var titles = await TitleRowsAsync(userId, terms, from, to, source, limit);
        var hits = titles.Select(row => new SearchHit(RecordingOf(row), "title", null)).ToList();
        if (hits.Count >= limit)
        {
            return hits;
        }

        var lines = await LineRowsAsync(userId, tsQuery, from, to, source, limit - hits.Count);
        hits.AddRange(lines.Select(row => new SearchHit(RecordingOf(row), "transcript", new SearchLine(row.StartMs, RecordingLabels.Length(row.StartMs), row.Text, links.At(row.Id, row.StartMs), SegmentIndex: row.SegmentIndex))));
        return hits;
    }

    private SearchRecording RecordingOf(RecordingRow row)
        => new(row.Id, row.Title, new DateTimeOffset(row.RecordedAt, TimeSpan.Zero).ToOffset(TimeSpan.FromMinutes(row.RecordedOffsetMinutes)), links.For(row.Id));

    private Task<List<RecordingRow>> TitleRowsAsync(Guid userId, IReadOnlyList<string> terms, DateTimeOffset? from, DateTimeOffset? to, SourceKind? source, int limit)
    {
        var parameters = new List<NpgsqlParameter> { new("user", userId), new("limit", limit) };
        var where = new StringBuilder(Filters(parameters, from, to, source));
        for (var i = 0; i < terms.Count; i++)
        {
            where.Append($" AND r.\"Title\" ILIKE @term{i}");
            parameters.Add(new NpgsqlParameter($"term{i}", $"%{terms[i]}%"));
        }

        var sql = $"""
            SELECT r."Id", r."Title", r."RecordedAt", r."RecordedOffsetMinutes"
            FROM "Recordings" r
            WHERE r."UserId" = @user AND r."DeletedAt" IS NULL{where}
            ORDER BY r."RecordedAt" DESC
            LIMIT @limit
            """;
        return db.Database.SqlQueryRaw<RecordingRow>(sql, parameters.ToArray<object>()).ToListAsync();
    }

    private Task<List<LineRow>> LineRowsAsync(Guid userId, string tsQuery, DateTimeOffset? from, DateTimeOffset? to, SourceKind? source, int limit)
    {
        var parameters = new List<NpgsqlParameter> { new("user", userId), new("tsquery", tsQuery), new("limit", limit) };
        var where = Filters(parameters, from, to, source);
        var sql = $"""
            SELECT r."Id", r."Title", r."RecordedAt", r."RecordedOffsetMinutes", f."StartMs", f."Text", s."Index" AS "SegmentIndex"
            FROM (
                SELECT "RecordingId", "StartMs", "Text",
                    -ts_rank_cd("SearchVector", to_tsquery('simple', @tsquery)) AS rank
                FROM "RecordingSegmentsFts"
                WHERE "SearchVector" @@ to_tsquery('simple', @tsquery)
            ) f
            JOIN "Recordings" r ON r."Id" = f."RecordingId"
            JOIN "RecordingSegments" s ON s."RecordingId" = f."RecordingId" AND s."StartMs" = f."StartMs" AND s."Text" = f."Text"
            WHERE r."UserId" = @user AND r."DeletedAt" IS NULL{where}
            GROUP BY s."RecordingId", s."Index", r."Id", r."Title", r."RecordedAt", r."RecordedOffsetMinutes", f."StartMs", f."Text"
            ORDER BY MIN(f.rank), r."RecordedAt" DESC, f."StartMs"
            LIMIT @limit
            """;
        return db.Database.SqlQueryRaw<LineRow>(sql, parameters.ToArray<object>()).ToListAsync();
    }

    private static string Filters(List<NpgsqlParameter> parameters, DateTimeOffset? from, DateTimeOffset? to, SourceKind? source)
    {
        var where = new StringBuilder();
        if (from != null)
        {
            where.Append($" AND r.\"RecordedAt\" + r.\"RecordedOffsetMinutes\"::bigint * {TICKS_PER_MINUTE} >= @from");
            parameters.Add(new NpgsqlParameter("from", from.Value.Ticks));
        }

        if (to != null)
        {
            where.Append($" AND r.\"RecordedAt\" + r.\"RecordedOffsetMinutes\"::bigint * {TICKS_PER_MINUTE} < @to");
            parameters.Add(new NpgsqlParameter("to", to.Value.Ticks));
        }

        if (source != null)
        {
            where.Append(" AND r.\"SourceKind\" = @source");
            parameters.Add(new NpgsqlParameter("source", source.Value.ToString()));
        }

        return where.ToString();
    }

    private record RecordingRow(Guid Id, string Title, long RecordedAt, int RecordedOffsetMinutes);

    private sealed record LineRow(Guid Id, string Title, long RecordedAt, int RecordedOffsetMinutes, long StartMs, string Text, int SegmentIndex) : RecordingRow(Id, Title, RecordedAt, RecordedOffsetMinutes);
}