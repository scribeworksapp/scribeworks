using System.ComponentModel;
using System.ComponentModel.DataAnnotations;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// list_action_items: the "Action items" section of the current summary of one recording, or of each of the person's own
// recordings in a date range, newest recording first. Scope read (D35).
[McpServerToolType]
public sealed class ListActionItemsTool
{
    public const string NAME = "list_action_items";

    public const string NONE_FOUND = "No action items found.";

    public const string NO_SUMMARY = "This recording has no summary yet. Use get_transcript for what was said.";

    private const string SECTION = "Action items";

    private const int DEFAULT_LIMIT = 20;

    private const int MAX_LIMIT = 50;

    private const int BATCH = 50;

    [McpServerTool(Name = NAME)]
    [Description("List action items from the person's own recordings' summaries. Give recording for one recording, or from and to (ISO dates) for the recordings made in that range, newest first. Each item has its owner (null when nobody was named), its text, its recording and, when it has a time, atMs, atLabel and a url that opens the recording at that moment. When there is a next page, nextCursor starts it.")]
    public Task<CallToolResult> ListActionItems(
        IAgentRecordings recordings,
        IAgentSummaries summaries,
        RecordingLinks links,
        IToolActivity activity,
        [Description("The recording's id. Give this, or from and to.")] string? recording = null,
        [Description("Only recordings made on or after this date (ISO 8601, such as 2026-12-01).")] string? from = null,
        [Description("Only recordings made on or before this date (ISO 8601).")] string? to = null,
        [Description("How many items to return, 20 by default, at most 50.")][Range(1, MAX_LIMIT)] int? limit = null,
        [Description("The nextCursor of the previous page.")] string? cursor = null)
        => McpToolErrors.Run(async () =>
        {
            var size = limit ?? DEFAULT_LIMIT;
            if (size is < 1 or > MAX_LIMIT)
            {
                throw new BadRequestException($"limit must be between 1 and {MAX_LIMIT}.");
            }

            var hasRecording = !string.IsNullOrWhiteSpace(recording);
            var fromDay = ListRecordingsTool.Day("from", from);
            var toDay = ListRecordingsTool.Day("to", to);
            if (hasRecording == (fromDay != null || toDay != null))
            {
                throw new BadRequestException("Give either recording, or from and to, but not both and not neither.");
            }

            var skip = ListRecordingsTool.Skip(cursor);
            var owned = hasRecording
                ? [await recordings.OwnAsync(recording!)]
                : await recordings.ListAsync(fromDay, toDay, null, 0, int.MaxValue);
            var (items, more, anySummary) = await CollectAsync(owned, summaries, links, skip, size);
            activity.Target(hasRecording ? owned[0].Id : null, hasRecording ? owned[0].Title : $"{items.Select(i => i.Recording.Id).Distinct().Count()} recordings");
            return new ListActionItemsResult(items, more ? ListRecordingsTool.Cursor(skip + size) : null, items.Count > 0 || skip > 0 ? null : Hint(hasRecording, anySummary));
        });

    // Walks the recordings newest first in batches, stopping as soon as one item past the page is found.
    private static async Task<(List<ActionItem> Items, bool More, bool AnySummary)> CollectAsync(
        IReadOnlyList<Recording> owned, IAgentSummaries summaries, RecordingLinks links, int skip, int size)
    {
        var page = new List<ActionItem>();
        var seen = 0;
        var anySummary = false;
        foreach (var batch in owned.Chunk(BATCH))
        {
            var markdown = await summaries.CurrentMarkdownAsync(batch.Select(r => r.Id).ToList());
            foreach (var r in batch.Where(r => markdown.ContainsKey(r.Id)))
            {
                anySummary = true;
                foreach (var item in ItemsOf(r, markdown[r.Id], links))
                {
                    if (seen++ < skip)
                    {
                        continue;
                    }

                    if (page.Count == size)
                    {
                        return (page, true, anySummary);
                    }

                    page.Add(item);
                }
            }
        }

        return (page, false, anySummary);
    }

    private static IEnumerable<ActionItem> ItemsOf(Recording r, string markdown, RecordingLinks links)
    {
        var recording = new ToolRecording(r.Id, r.Title, links.For(r.Id));
        return SummaryMarkdownParser.Parse(markdown).Sections
            .Where(s => s.Heading.Trim().Equals(SECTION, StringComparison.OrdinalIgnoreCase))
            .SelectMany(s => s.Items)
            .Select(i => GetSummaryTool.Item(i, r.Id, links))
            .Select(i => new ActionItem(recording, i.Owner, i.Text, i.AtMs, i.AtLabel, i.Url));
    }

    private static string Hint(bool oneRecording, bool anySummary)
        => oneRecording && !anySummary ? NO_SUMMARY : NONE_FOUND;
}
