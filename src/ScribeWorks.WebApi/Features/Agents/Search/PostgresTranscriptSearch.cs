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

    // ts_rank_cd flag 2 divides by document length, closer to FTS5 bm25 preferring short, focused hits.
    private const int RankNormalization = 2;

    public async Task<IReadOnlyList<SearchHit>> SearchAsync(Guid userId, string query, DateTimeOffset? from, DateTimeOffset? to, SourceKind? source, int limit)
    {
        var boundQuery = PostgresSearchText.ForParameter(query);
        var terms = Fts5Query.Terms(query);
        var indexedTermCount = await QueryTermCountAsync(boundQuery);
        if (limit < 1 || (terms.Count == 0 && indexedTermCount == 0))
        {
            return [];
        }

        var titles = await TitleRowsAsync(userId, terms, from, to, source, limit);
        var hits = titles.Select(row => new SearchHit(RecordingOf(row), "title", null)).ToList();
        if (hits.Count >= limit || indexedTermCount == 0)
        {
            return hits;
        }

        var lines = await LineRowsAsync(userId, boundQuery, from, to, source, limit - hits.Count);
        hits.AddRange(lines.Select(row => new SearchHit(RecordingOf(row), "transcript", new SearchLine(row.StartMs, RecordingLabels.Length(row.StartMs), row.Text, links.At(row.Id, row.StartMs), SegmentIndex: row.SegmentIndex))));
        return hits;
    }

    private SearchRecording RecordingOf(RecordingRow row)
        => new(row.Id, row.Title, new DateTimeOffset(row.RecordedAt, TimeSpan.Zero).ToOffset(TimeSpan.FromMinutes(row.RecordedOffsetMinutes)), links.For(row.Id));

    private Task<int> QueryTermCountAsync(string query)
        => db.Database.SqlQueryRaw<int>(
            "SELECT coalesce(array_length(scribeworks_search_query_terms({0}), 1), 0) AS \"Value\"",
            query).SingleAsync();

    private Task<List<RecordingRow>> TitleRowsAsync(Guid userId, IReadOnlyList<string> terms, DateTimeOffset? from, DateTimeOffset? to, SourceKind? source, int limit)
    {
        var parameters = new List<NpgsqlParameter> { new("user", userId), new("limit", limit) };
        var where = new StringBuilder(Filters(parameters, from, to, source));
        for (var i = 0; i < terms.Count; i++)
        {
            where.Append($" AND scribeworks_ascii_downcase(r.\"Title\") LIKE '%' || scribeworks_ascii_downcase(@term{i}) || '%'");
            parameters.Add(new NpgsqlParameter($"term{i}", terms[i]));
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

    private Task<List<LineRow>> LineRowsAsync(Guid userId, string query, DateTimeOffset? from, DateTimeOffset? to, SourceKind? source, int limit)
    {
        var parameters = new List<NpgsqlParameter> { new("user", userId), new("q", query), new("limit", limit) };
        var where = Filters(parameters, from, to, source);
        var sql = $"""
            WITH q AS MATERIALIZED (
                SELECT scribeworks_search_tsquery(@q) AS tsq
            )
            SELECT r."Id", r."Title", r."RecordedAt", r."RecordedOffsetMinutes", f."StartMs", f."Text", f."Index" AS "SegmentIndex"
            FROM "RecordingSegmentsFts" f
            JOIN "Recordings" r ON r."Id" = f."RecordingId"
            CROSS JOIN q
            WHERE r."UserId" = @user AND r."DeletedAt" IS NULL
              AND q.tsq IS NOT NULL
              AND f."SearchVector" @@ q.tsq{where}
            ORDER BY ts_rank_cd(f."SearchVector", q.tsq, {RankNormalization}) DESC, r."RecordedAt" DESC, f."StartMs"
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