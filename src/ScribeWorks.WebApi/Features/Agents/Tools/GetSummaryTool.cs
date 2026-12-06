using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// get_summary: the current summary of one of the person's own recordings. Scope read. It never starts a summary (D34).
[McpServerToolType]
public sealed class GetSummaryTool
{
    public const string NAME = "get_summary";

    public const string NO_SUMMARY = "No summary yet. Use get_transcript for what was said.";

    public const string RUNNING = "A summary is being made. Use get_transcript for what was said meanwhile.";

    public const string FAILED = "The summary failed. Use get_transcript for what was said.";

    public const string REGENERATING = "A new version is being made. This is the current one.";

    public const string LAST_RUN_FAILED = "The latest summary run failed. This is the last good version.";

    [McpServerTool(Name = NAME)]
    [Description("Get the summary of one of the person's own recordings: an overview, then sections such as key points, decisions and action items. Each item has its text, owner (null when nobody was named) and, when it has a time, atMs, atLabel and a url that opens the recording at that moment. markdown is the stored text. When the recording has no summary yet, the fields are empty and note says to use get_transcript.")]
    public Task<CallToolResult> GetSummary(
        IAgentRecordings recordings,
        ISummaryService summaries,
        RecordingLinks links,
        IToolActivity activity,
        [Description("The recording's id.")] string recording)
        => McpToolErrors.Run(async () =>
        {
            var r = await recordings.OwnAsync(recording);
            activity.Target(r.Id, r.Title);
            var card = await summaries.GetAsync(r.Id);
            return new GetSummaryResult(
                new ToolRecording(r.Id, r.Title, links.For(r.Id)),
                card.State,
                card.StateLabel,
                card.Template?.Name,
                card.MadeLabel,
                card.EditedLabel,
                card.Overview,
                card.Sections.Select(s => new SummarySectionResult(s.Heading, s.Items.Select(i => Item(i, r.Id, links)).ToList())).ToList(),
                card.Markdown,
                NoteOf(card.State, card.Markdown != null));
        });

    public static SummaryItemResult Item(Summaries.Contracts.SummaryItemView item, Guid recordingId, RecordingLinks links)
        => new(item.Text, item.Owner, item.AtMs, item.AtLabel, item.AtMs is { } at ? links.At(recordingId, at) : null);

    private static string? NoteOf(string state, bool hasVersion)
    {
        if (!hasVersion)
        {
            return state switch
            {
                SummaryStates.Failed => FAILED,
                SummaryStates.Queued or SummaryStates.Detecting or SummaryStates.Summarising or SummaryStates.Combining => RUNNING,
                _ => NO_SUMMARY,
            };
        }

        return state switch
        {
            SummaryStates.Failed => LAST_RUN_FAILED,
            SummaryStates.Queued or SummaryStates.Detecting or SummaryStates.Summarising or SummaryStates.Combining => REGENERATING,
            _ => null,
        };
    }
}
