using System.Buffers.Text;
using System.ComponentModel;
using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Text;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Tags;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// list_recordings: the person's own recordings, newest first. Scope read.
[McpServerToolType]
public sealed class ListRecordingsTool
{
    public const string NAME = "list_recordings";

    public const string NONE_YET = "No recordings yet. Record or import on the ScribeWorks phone app.";

    public const string NONE_MATCH = "No recordings match those filters.";

    public const string NO_TAGS = "You have no tags yet. Add them in Settings › Tags.";

    private const int DEFAULT_LIMIT = 20;

    private const int MAX_LIMIT = 50;

    [McpServerTool(Name = NAME)]
    [Description("List the person's own recordings, newest first. Give from and to (ISO dates) to limit the recording date, source to limit where it came from, and tag to limit it to one of the person's tags. Each recording lists its tags and has a url that opens it. When there is a next page, nextCursor starts it.")]
    public Task<CallToolResult> ListRecordings(
        IAgentRecordings recordings,
        RecordingLinks links,
        IRecordingTags tags,
        IToolActivity activity,
        [Description("Only recordings made on or after this date (ISO 8601, such as 2026-12-01).")] string? from = null,
        [Description("Only recordings made on or before this date (ISO 8601).")] string? to = null,
        [Description("Only recordings from this source kind, such as file.")] string? source = null,
        [Description("Only recordings with this tag, by name, such as Hiring. Capital letters don't matter.")] string? tag = null,
        [Description("How many recordings to return, 20 by default, at most 50.")][Range(1, MAX_LIMIT)] int? limit = null,
        [Description("The nextCursor of the previous page.")] string? cursor = null)
        => McpToolErrors.Run(async () =>
        {
            var fromDay = Day("from", from);
            var toDay = Day("to", to);
            var kind = Kind(source);
            var size = limit ?? DEFAULT_LIMIT;
            if (size is < 1 or > MAX_LIMIT)
            {
                throw new BadRequestException($"limit must be between 1 and {MAX_LIMIT}.");
            }

            var skip = Skip(cursor);
            var tagId = await TagAsync(recordings, tag);
            var rows = await recordings.ListAsync(fromDay, toDay, kind, skip, size + 1, tagId);
            var page = rows.Take(size).ToList();
            activity.Target(null, $"{Filters(from, to, kind, tagId != null)} · {page.Count} found");
            var filtered = fromDay != null || toDay != null || kind != null || tagId != null;
            var pageTags = await tags.ForAsync([.. page.Select(r => r.Id)]);
            return new ListRecordingsResult(
                page.Select(r => Summary(r, links, pageTags[r.Id].Select(t => t.Name).ToList())).ToList(),
                rows.Count > size ? Cursor(skip + size) : null,
                await HintAsync(recordings, page.Count + skip, filtered));
        });

    public static RecordingSummary Summary(Recording r, RecordingLinks links, IReadOnlyList<string> tags) => new(
        r.Id,
        r.Title,
        r.RecordedAt.ToOffset(r.RecordedOffset),
        Moment(r.RecordedAt, r.RecordedOffset),
        r.DurationMs,
        Duration(r.DurationMs),
        RecordingLabels.Kind(r.SourceKind),
        r.Words,
        tags,
        links.For(r.Id));

    // "Fri 5 Dec, 13:30" in the offset the recording was made in.
    public static string Moment(DateTimeOffset moment, TimeSpan offset)
        => moment.ToOffset(offset).ToString("ddd d MMM, HH:mm", CultureInfo.InvariantCulture);

    // "2 h", "1 h 5 min", "45 min" or "30 s".
    public static string Duration(long durationMs)
    {
        var time = TimeSpan.FromMilliseconds(durationMs);
        if (time.TotalHours >= 1)
        {
            return time.Minutes == 0 ? $"{(int)time.TotalHours} h" : $"{(int)time.TotalHours} h {time.Minutes} min";
        }

        return time.TotalMinutes >= 1 ? $"{(int)time.TotalMinutes} min" : $"{(int)time.TotalSeconds} s";
    }

    // S16: set only when there is nothing to list; a filter that matched nothing is told apart from no recordings at all.
    private static async Task<string?> HintAsync(IAgentRecordings recordings, int seen, bool filtered)
    {
        if (seen > 0)
        {
            return null;
        }

        return filtered && await recordings.AnyAsync() ? NONE_MATCH : NONE_YET;
    }

    public static DateOnly? Day(string argument, string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        if (DateOnly.TryParseExact(value.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day))
        {
            return day;
        }

        throw new BadRequestException($"{argument} must be an ISO date such as 2026-12-01.");
    }

    // The id of the person's live tag with this name (case ignored), null when none was asked for.
    private static async Task<Guid?> TagAsync(IAgentRecordings recordings, string? tag)
    {
        if (string.IsNullOrWhiteSpace(tag))
        {
            return null;
        }

        var own = await recordings.TagsAsync();
        if (own.Count == 0)
        {
            throw new BadRequestException(NO_TAGS);
        }

        var key = TagText.KeyOf(TagText.Clean(tag));
        return own.FirstOrDefault(t => TagText.KeyOf(t.Name) == key)?.Id
            ?? throw new BadRequestException($"tag must be one of your tags: {string.Join(", ", own.Select(t => t.Name))}.");
    }

    private static SourceKind? Kind(string? source)
    {
        if (string.IsNullOrWhiteSpace(source))
        {
            return null;
        }

        if (Enum.TryParse<SourceKind>(source.Trim(), ignoreCase: true, out var kind) && Enum.IsDefined(kind))
        {
            return kind;
        }

        throw new BadRequestException($"source must be one of {string.Join(", ", Enum.GetNames<SourceKind>().Select(n => n.ToLowerInvariant()))}.");
    }

    // The target: what was asked for, never anything the recordings said.
    private static string Filters(string? from, string? to, SourceKind? kind, bool tagged)
    {
        var parts = new List<string>();
        if (!string.IsNullOrWhiteSpace(from))
        {
            parts.Add($"from {from.Trim()}");
        }

        if (!string.IsNullOrWhiteSpace(to))
        {
            parts.Add($"to {to.Trim()}");
        }

        if (kind != null)
        {
            parts.Add($"source {RecordingLabels.Kind(kind.Value)}");
        }

        if (tagged)
        {
            parts.Add("tag");
        }

        return parts.Count == 0 ? "all recordings" : string.Join(" ", parts);
    }

    // The cursor is how many recordings the pages before it held, as base64url text.
    public static string Cursor(int skip) => Base64Url.EncodeToString(Encoding.UTF8.GetBytes(skip.ToString(CultureInfo.InvariantCulture)));

    public static int Skip(string? cursor)
    {
        if (string.IsNullOrWhiteSpace(cursor))
        {
            return 0;
        }

        try
        {
            if (int.TryParse(Encoding.UTF8.GetString(Base64Url.DecodeFromChars(cursor.Trim())), NumberStyles.None, CultureInfo.InvariantCulture, out var skip))
            {
                return skip;
            }
        }
        catch (FormatException)
        {
            // Not base64url: the same refusal as a number that does not parse.
        }

        throw new BadRequestException("cursor is not one this tool gave. Use the nextCursor of the previous page.");
    }
}
