using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Summaries.Pipeline;

namespace ScribeWorks.WebApi.Tests.Cleanup;

// A host with a fake ILlmSettings and a CleanupSeed. Recordings are made over HTTP.
public abstract class CleanupFixture : ApiTestFixture
{
    private int _next;

    protected FakeLlmSettings Settings { get; } = new();

    protected CleanupSeed Seed => new(Factory.Services, Clock);

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.RemoveAll<ILlmSettings>();
        services.AddSingleton<ILlmSettings>(Settings);
    };

    [SetUp]
    public void ResetSettings() => Settings.Setup = FakeLlmSettings.Ready();

    protected async Task<Guid> UploadAsync(HttpClient? client = null, string text = "hello there world")
    {
        var request = new CreateRecordingRequest(
            "plaud",
            "Plaud NotePin",
            $"cleanup-{Interlocked.Increment(ref _next)}",
            "Weekly planning",
            new DateTimeOffset(2026, 12, 5, 7, 15, 0, TimeSpan.FromHours(7)),
            60_000,
            "Pixel 9",
            "en",
            "whisper-small",
            [new SegmentInput(0, 4200, text)]);
        var response = await (client ?? Client).PostAsJsonAsync("/api/recordings", request);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
    }
}
