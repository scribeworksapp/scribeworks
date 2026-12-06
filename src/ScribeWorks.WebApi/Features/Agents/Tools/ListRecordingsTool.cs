using System.ComponentModel;
using System.ComponentModel.DataAnnotations;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// list_recordings: the person's own recordings, newest first. Scope read.
[McpServerToolType]
public sealed class ListRecordingsTool
{
    public const string NAME = "list_recordings";

    [McpServerTool(Name = NAME)]
    [Description("List the person's own recordings, newest first. Give from and to (ISO dates) to limit the recording date, and source to limit where it came from. Each recording has a url that opens it. When there is a next page, nextCursor starts it.")]
#pragma warning disable S1135, S1172
    // TODO: real list_recordings
    public Task<CallToolResult> ListRecordings(
        [Description("Only recordings made on or after this date (ISO 8601, such as 2026-12-01).")] string? from = null,
        [Description("Only recordings made on or before this date (ISO 8601).")] string? to = null,
        [Description("Only recordings from this source kind, such as file.")] string? source = null,
        [Description("How many recordings to return, 20 by default, at most 50.")][Range(1, 50)] int? limit = null,
        [Description("The nextCursor of the previous page.")] string? cursor = null)
        => McpToolErrors.Run(() => Task.FromResult(new ListRecordingsResult(
            [
                new RecordingSummary(
                    FakeToolData.RecordingId,
                    FakeToolData.TITLE,
                    FakeToolData.RecordedAt,
                    "Fri 5 Dec, 13:30",
                    7_200_000,
                    "2 h",
                    "file",
                    18_420,
                    FakeToolData.URL),
            ],
            null,
            null)));
#pragma warning restore S1135, S1172
}
