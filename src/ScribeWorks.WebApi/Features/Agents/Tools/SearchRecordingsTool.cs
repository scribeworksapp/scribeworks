using System.ComponentModel;
using System.ComponentModel.DataAnnotations;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Features.Agents.Search;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// search_recordings: titles first, then transcript lines by rank, in the person's own recordings. Scope read.
[McpServerToolType]
public sealed class SearchRecordingsTool
{
    public const string NAME = "search_recordings";

    [McpServerTool(Name = NAME)]
    [Description("Search the person's own recordings by title and by what was said. Each hit names the recording and, for a match in the transcript, the line with its time and a url that opens the recording at that moment.")]
#pragma warning disable S1135, S1172
    // TODO: real search_recordings
    public Task<CallToolResult> SearchRecordings(
        [Description("The words to look for.")][StringLength(300, MinimumLength = 1)] string query,
        [Description("Only recordings made on or after this date (ISO 8601, such as 2026-12-01).")] string? from = null,
        [Description("Only recordings made on or before this date (ISO 8601).")] string? to = null,
        [Description("Only recordings from this source kind, such as file.")] string? source = null,
        [Description("How many hits to return, 10 by default, at most 25.")][Range(1, 25)] int? limit = null)
        => McpToolErrors.Run(() => Task.FromResult(new SearchRecordingsResult(
            [
                new SearchHit(
                    new SearchRecording(
                        FakeToolData.RecordingId,
                        FakeToolData.TITLE,
                        FakeToolData.RecordedAt,
                        FakeToolData.URL),
                    "transcript",
                    new SearchLine(
                        754_000,
                        "12:34",
                        "We agreed to ship the beta on Thursday.",
                        FakeToolData.UrlAt(754))),
            ],
            null)));
#pragma warning restore S1135, S1172
}
