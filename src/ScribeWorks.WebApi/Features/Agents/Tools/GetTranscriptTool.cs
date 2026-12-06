using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// get_transcript: at most 15 minutes of a recording's transcript from a point in it, paged. Scope read.
[McpServerToolType]
public sealed class GetTranscriptTool
{
    public const string NAME = "get_transcript";

    [McpServerTool(Name = NAME)]
    [Description("Get the transcript of one of the person's own recordings, at most 15 minutes of audio from from (the start by default), stopping early at to. Each line has its start time and a url that opens the recording at that moment. When there is more, nextCursor starts the next page.")]
#pragma warning disable S1135, S1172
    // TODO: real get_transcript
    public Task<CallToolResult> GetTranscript(
        [Description("The recording's id.")] string recording,
        [Description("Where to start, in seconds or as m:ss or h:mm:ss. The start of the recording by default.")] string? from = null,
        [Description("Where to stop, in seconds or as m:ss or h:mm:ss. At most 15 minutes after from.")] string? to = null,
        [Description("raw (the default) or clean. There is no cleaned-up version yet, so clean returns the raw transcript and says so in note.")] string? version = null,
        [Description("The nextCursor of the previous page.")] string? cursor = null)
        => McpToolErrors.Run(() => Task.FromResult(new GetTranscriptResult(
            new ToolRecording(
                FakeToolData.RecordingId,
                FakeToolData.TITLE,
                FakeToolData.URL),
            "raw",
            null,
            "0:00",
            "15:00",
            [
                new TranscriptLine(
                    4_000,
                    "0:04",
                    "Morning everyone, let's start with the beta.",
                    FakeToolData.UrlAt(4)),
            ],
            "900000")));
#pragma warning restore S1135, S1172
}
