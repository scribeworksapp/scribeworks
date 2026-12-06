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
public sealed class SearchRecordingsTool(ICurrentAgent agent, ITranscriptSearch search, IAgentSpeakers speakers, IToolActivity activity, AppDbContext db)
{
    public const string NAME = "search_recordings";

    public const string NO_RECORDINGS_HINT = "No recordings yet. Record or import on the ScribeWorks phone app.";

    private const int DEFAULT_LIMIT = 10;

    private const int MAX_LIMIT = 25;

    private const int MAX_QUERY = 300;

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
            Validate(query, limit);
            var found = await search.SearchAsync(agent.UserId, query, ParseFrom(from), ParseTo(to), ParseSource(source), limit ?? DEFAULT_LIMIT);
            var hits = await NameSpeakersAsync(found);
            activity.Target(null, $"\"{Cut(query)}\" · {hits.Count} found");
            var hint = hits.Count == 0 && !await db.Recordings.AnyAsync(r => r.UserId == agent.UserId && r.DeletedAt == null) ? NO_RECORDINGS_HINT : null;
            return new SearchRecordingsResult(hits, hint);
        });

    // The search finds lines by their text; who said each one is read from the line's own segment.
    private async Task<IReadOnlyList<SearchHit>> NameSpeakersAsync(IReadOnlyList<SearchHit> hits)
    {
        var named = new List<SearchHit>();
        var lookups = new Dictionary<Guid, SpeakerLookup>();
        foreach (var hit in hits)
        {
            if (hit.Line is not { } line)
            {
                named.Add(hit);
                continue;
            }

            var id = hit.Recording.Id;
            if (!lookups.TryGetValue(id, out var who))
            {
                who = lookups[id] = await speakers.LookupAsync(id);
            }

            var segment = await db.RecordingSegments.AsNoTracking()
                .FirstOrDefaultAsync(s => s.RecordingId == id && s.StartMs == line.StartMs && s.Text == line.Text);
            var speaker = segment == null ? null : who.Of(segment);
            named.Add(hit with { Line = line with { Speaker = speaker?.Label, SpeakerId = speaker?.Id } });
        }

        return named;
    }

    // The schema attributes only describe the arguments to the client; nothing enforces them, so check here.
    private static void Validate(string query, int? limit)
    {
        if (string.IsNullOrWhiteSpace(query))
        {
            throw new BadRequestException("query must not be blank.");
        }
        if (query.Length > MAX_QUERY)
        {
            throw new BadRequestException($"query must be at most {MAX_QUERY} characters.");
        }
        if (Fts5Query.Match(query) == null)
        {
            throw new BadRequestException("query must contain at least one word to look for.");
        }
        if (limit is < 1 or > MAX_LIMIT)
        {
            throw new BadRequestException($"limit must be between 1 and {MAX_LIMIT}.");
        }
    }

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
