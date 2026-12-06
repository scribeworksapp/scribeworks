using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Recordings.Contracts;

namespace ScribeWorks.WebApi.Tests.Agents;

// Uploads a recording with segments through the public API, as the phone does (C5). Read-only for every other task.
public static class AgentTestRecordings
{
    private static readonly DateTimeOffset DefaultRecordedAt = new(2026, 12, 5, 13, 30, 0, TimeSpan.FromHours(7));

    // Returns the new recording's id. The client is whoever should own it.
    public static async Task<Guid> UploadAsync(HttpClient client, string title, IReadOnlyList<SegmentInput> segments, DateTimeOffset? recordedAt = null)
    {
        var request = new CreateRecordingRequest(
            "file",
            "Test file",
            Guid.NewGuid().ToString("N"),
            title,
            recordedAt ?? DefaultRecordedAt,
            Math.Max(1, segments.Count == 0 ? 1 : segments.Max(s => s.EndMs)),
            null,
            "en",
            "whisper-small",
            segments);
        var response = await client.PostAsJsonAsync("/api/recordings", request);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
    }
}
