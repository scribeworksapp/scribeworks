using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// get_recording: one of the person's own recordings, with the number of transcript pages. Scope read.
[McpServerToolType]
public sealed class GetRecordingTool
{
    public const string NAME = "get_recording";

    [McpServerTool(Name = NAME)]
    [Description("Get one of the person's own recordings: when it was made, how long it is, where it came from, its language and how many 15-minute pages of transcript get_transcript returns.")]
#pragma warning disable S1135, S1172
    // TODO: real get_recording
    public Task<CallToolResult> GetRecording(
        [Description("The recording's id.")] string recording)
        => McpToolErrors.Run(() => Task.FromResult(new GetRecordingResult(
            FakeToolData.RecordingId,
            FakeToolData.TITLE,
            FakeToolData.RecordedAt,
            "Fri 5 Dec, 13:30",
            7_200_000,
            "2 h",
            "file",
            "Test file",
            18_420,
            "en",
            "Fri 5 Dec, 15:40",
            "Fri 5 Dec, 15:41",
            FakeToolData.URL,
            8)));
#pragma warning restore S1135, S1172
}
