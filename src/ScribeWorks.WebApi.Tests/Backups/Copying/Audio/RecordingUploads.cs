using System.Net.Http.Headers;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Recordings.Contracts;

namespace ScribeWorks.WebApi.Tests.Backups.Copying.Audio;

// Recordings and their audio, made the way the phone makes them.
internal static class RecordingUploads
{
    public static async Task<Guid> CreateAsync(HttpClient client)
    {
        var request = new CreateRecordingRequest(
            "plaud",
            "Recorder",
            Guid.NewGuid().ToString("N"),
            "Standup",
            new DateTimeOffset(2026, 12, 5, 7, 15, 0, TimeSpan.Zero),
            60_000,
            "Pixel 9",
            "en",
            "whisper-small",
            [new SegmentInput(0, 4200, "Okay, let's start.")],
            CopiedAt: null,
            TranscribedAt: null);
        var response = await client.PostAsJsonAsync("/api/recordings", request);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
    }

    public static async Task PutAsync(HttpClient client, Guid id, Stream audio, string contentType = "audio/mp4")
    {
        using var content = new StreamContent(audio);
        content.Headers.ContentType = new MediaTypeHeaderValue(contentType);
        (await client.PutAsync($"/api/recordings/{id}/audio", content)).EnsureSuccessStatusCode();
    }

    // A new recording with this audio.
    public static async Task<Guid> AddAsync(HttpClient client, byte[] audio)
    {
        var id = await CreateAsync(client);
        await PutAsync(client, id, new MemoryStream(audio));
        return id;
    }
}
