using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// get_transcript: at most 15 minutes of a recording's transcript from a point in it, paged. Scope read.
[McpServerToolType]
public sealed class GetTranscriptTool
{
    public const string NAME = "get_transcript";

    public const string NO_CLEAN_VERSION = "There's no cleaned-up version yet, so this is the raw transcript.";

    private const string RAW = "raw";

    private const string CLEAN = "clean";

    [McpServerTool(Name = NAME)]
    [Description("Get the transcript of one of the person's own recordings, at most 15 minutes of audio from from (the start by default), stopping early at to. Each line has its start time, who said it (speaker and speakerId, null when unknown) and a url that opens the recording at that moment. When there is more, nextCursor starts the next page.")]
    public Task<CallToolResult> GetTranscript(
        IAgentRecordings recordings,
        IAgentSpeakers speakers,
        RecordingLinks links,
        IToolActivity activity,
        [Description("The recording's id.")] string recording,
        [Description("Where to start, in seconds or as m:ss or h:mm:ss. The start of the recording by default.")] string? from = null,
        [Description("Where to stop, in seconds or as m:ss or h:mm:ss. At most 15 minutes after from.")] string? to = null,
        [Description("clean (the default) or raw. Clean is the cleaned-up text, with the person's corrections. A recording that has no cleaned-up text yet comes back raw, and note says so.")] string? version = null,
        [Description("The nextCursor of the previous page.")] string? cursor = null)
        => McpToolErrors.Run(async () =>
        {
            var r = await recordings.OwnAsync(recording);
            activity.Target(r.Id, r.Title);
            var wantsClean = WantsClean(version);
            var startMs = StartOf(from, cursor);
            long? stopMs = string.IsNullOrWhiteSpace(to) ? null : TranscriptPaging.ParseTime("to", to);
            var window = TranscriptPaging.WindowOf(startMs, stopMs);
            // A page of a short recording ends where the recording does.
            var endLabelMs = r.DurationMs > window.StartMs ? Math.Min(window.EndMs, r.DurationMs) : window.EndMs;
            var fromLabel = TranscriptPaging.Label(window.StartMs);
            var toLabel = TranscriptPaging.Label(endLabelMs);
            activity.Target(r.Id, $"{r.Title} · {fromLabel}–{toLabel}");

            var segments = await recordings.SegmentsAsync(r.Id, window.StartMs, window.EndMs);
            var anythingAfter = window.ReachesPageEnd && await recordings.AnySegmentAsync(r.Id, window.EndMs, stopMs);
            var clean = wantsClean ? await recordings.CleanTextAsync(r.Id, segments.Select(s => s.Index).ToList()) : null;
            var who = await speakers.LookupAsync(r.Id);
            return new GetTranscriptResult(
                new ToolRecording(r.Id, r.Title, links.For(r.Id)),
                clean == null ? RAW : CLEAN,
                wantsClean && clean == null ? NO_CLEAN_VERSION : null,
                fromLabel,
                toLabel,
                segments.Select(s => Line(s, TextOf(s, clean), who.Of(s), links.At(r.Id, s.StartMs))).ToList(),
                TranscriptPaging.NextCursor(window, anythingAfter));
        });

    // A line with no clean row keeps its raw text.
    private static string TextOf(RecordingSegment s, IReadOnlyDictionary<int, string>? clean)
        => clean != null && clean.TryGetValue(s.Index, out var text) ? text : s.Text;

    private static TranscriptLine Line(RecordingSegment s, string text, ToolSpeaker? speaker, string url)
        => new(s.StartMs, TranscriptPaging.Label(s.StartMs), text, url, speaker?.Label, speaker?.Id);

    // No version counts as clean (D5); anything but raw or clean is an argument error.
    private static bool WantsClean(string? version)
    {
        if (string.IsNullOrWhiteSpace(version) || version.Trim().Equals(CLEAN, StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        return version.Trim().Equals(RAW, StringComparison.OrdinalIgnoreCase)
            ? false
            : throw new BadRequestException("version must be raw or clean.");
    }

    // The cursor is the previous page's end, so it wins over from; with neither the page starts at the beginning.
    private static long StartOf(string? from, string? cursor)
    {
        if (!string.IsNullOrWhiteSpace(cursor))
        {
            return TranscriptPaging.ParseCursor(cursor.Trim());
        }

        return string.IsNullOrWhiteSpace(from) ? 0 : TranscriptPaging.ParseTime("from", from);
    }
}
