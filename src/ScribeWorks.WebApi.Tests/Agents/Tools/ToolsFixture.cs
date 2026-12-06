using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Agents.Mcp;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Agents.Tools;

// Shared plumbing for the real tools' tests: a person with a recording uploaded through the API, and an agent for them.
public abstract class ToolsFixture : RecordingsFixture
{
    protected const string NO_RECORDING = "No recording with that id.";

    // The test host's public URL, as McpTransportTests relies on.
    protected const string PUBLIC = "http://localhost";

    protected static SegmentInput Line(double startSeconds, string text)
        => new((int)(startSeconds * 1000), (int)(startSeconds * 1000) + 1000, text);

    protected async Task<(HttpClient Person, McpTestClient Agent)> PersonWithAgentAsync(string email, string scope = "read rename")
        => (ClientFor(await TestUsers.ApprovedAsync(email)), await McpTestClient.ForAgentAsync(this, email, scope));

    protected static Task<Guid> UploadAsync(HttpClient person, string title, IReadOnlyList<SegmentInput> segments, DateTimeOffset? recordedAt = null)
        => AgentTestRecordings.UploadAsync(person, title, segments, recordedAt);

    // A recording whose phone said when it was transcribed (15:40 on the day it was recorded, at +07:00).
    protected static async Task<Guid> UploadTranscribedAsync(HttpClient person, string title, IReadOnlyList<SegmentInput> segments, DateTimeOffset recordedAt)
        => await CreateAsync(person, NewRequest(Guid.NewGuid().ToString("N"), "file", title) with
        {
            RecordedAt = recordedAt,
            DurationMs = segments.Max(s => s.EndMs),
            Segments = segments,
            TranscribedAt = new DateTimeOffset(recordedAt.Year, recordedAt.Month, recordedAt.Day, 15, 40, 0, TimeSpan.FromHours(7)),
        });

    protected static JsonNode Node(JsonElement json) => JsonNode.Parse(json.GetRawText())!;
}
