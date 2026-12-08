using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Recordings.Contracts;

namespace ScribeWorks.WebApi.Tests.Ai.Api;

// Plumbing the AI API tests share: a recording through the public API, and a response body as JSON.
public static class AiApiTestData
{
    public static async Task<Guid> CreateRecordingAsync(HttpClient owner, string externalId = "ai-api-1")
    {
        var request = new CreateRecordingRequest(
            "plaud",
            "Plaud NotePin",
            externalId,
            "Plaud · 5 Dec 07:15",
            new DateTimeOffset(2026, 12, 5, 7, 15, 0, TimeSpan.FromHours(7)),
            3_723_000,
            "Pixel 9",
            "en",
            "whisper-small",
            [new SegmentInput(0, 4200, "Okay, let's start with the roadmap.")]);
        var response = await owner.PostAsJsonAsync("/api/recordings", request);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
    }

    public static async Task<JsonNode?> JsonOf(HttpResponseMessage response) => await response.Content.ReadFromJsonAsync<JsonNode>();

    public static string ErrorOf(JsonNode? body) => body!["error"]!.GetValue<string>();
}
