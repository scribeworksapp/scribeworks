using System.ComponentModel;
using System.ComponentModel.DataAnnotations;
using System.Globalization;
using Microsoft.EntityFrameworkCore;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Search;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// search_recordings: titles first, then transcript lines by rank, in the person's own recordings. Scope read.
[McpServerToolType]
public sealed class SearchRecordingsTool(ICurrentAgent agent, ITranscriptSearch search, IToolActivity activity, AppDbContext db)
{
    public const string NAME = "search_recordings";

    public const string NO_RECORDINGS_HINT = "No recordings yet. Record or import on the ScribeWorks phone app.";

    private const int DEFAULT_LIMIT = 10;

    [McpServerTool(Name = NAME)]
    [Description("Search the person's own recordings by title and by what was said. Each hit names the recording and, for a match in the transcript, the line with its time and a url that opens the recording at that moment.")]
    public Task<CallToolResult> SearchRecordings(
        [Description("The words to look for.")][StringLength(300, MinimumLength = 1)] string query,
        [Description("Only recordings made on or after this date (ISO 8601, such as 2026-12-01).")] string? from = null,
        [Description("Only recordings made on or before this date (ISO 8601).")] string? to = null,
        [Description("Only recordings from this source kind, such as file.")] string? source = null,
        [Description("How many hits to return, 10 by default, at most 25.")][Range(1, 25)] int? limit = null)
        => McpToolErrors.Run(async () =>
        {
            var hits = await search.SearchAsync(agent.UserId, query, ParseFrom(from), ParseTo(to), ParseSource(source), limit ?? DEFAULT_LIMIT);
            activity.Target(null, $"\"{Cut(query)}\" · {hits.Count} found");
            var hint = hits.Count == 0 && !await db.Recordings.AnyAsync(r => r.UserId == agent.UserId && r.DeletedAt == null) ? NO_RECORDINGS_HINT : null;
            return new SearchRecordingsResult(hits, hint);
        });

    private static string Cut(string query) => query.Length <= 200 ? query : query[..200];

    // A date alone is the start of that day.
    private static DateTimeOffset? ParseFrom(string? text) => text == null ? null : Parse("from", text, 0);

    // A date alone includes that whole day, so the search gets the start of the next one (its to is exclusive).
    private static DateTimeOffset? ParseTo(string? text) => text == null ? null : Parse("to", text, 1);

    private static DateTimeOffset Parse(string argument, string text, int daysForDateOnly)
    {
        if (DateOnly.TryParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date))
        {
            return new DateTimeOffset(date.AddDays(daysForDateOnly).ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
        }
        if (DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var moment))
        {
            return moment;
        }
        throw new BadRequestException($"{argument} must be an ISO 8601 date, such as 2026-12-01.");
    }

    private static SourceKind? ParseSource(string? text)
    {
        if (text == null)
        {
            return null;
        }
        return Enum.TryParse<SourceKind>(text, ignoreCase: true, out var kind) && Enum.IsDefined(kind)
            ? kind
            : throw new BadRequestException($"source must be one of {string.Join(", ", Enum.GetNames<SourceKind>().Select(n => n.ToLowerInvariant()))}.");
    }
}
