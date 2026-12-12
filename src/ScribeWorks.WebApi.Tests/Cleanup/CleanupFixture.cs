using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using ScribeWorks.WebApi.Features.Cleanup.Pipeline;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.Pipeline;

namespace ScribeWorks.WebApi.Tests.Cleanup;

// A host with a fake ILlmSettings and a CleanupSeed. Recordings are made over HTTP.
public abstract class CleanupFixture : ApiTestFixture
{
    private int _next;

    protected FakeLlmSettings Settings { get; } = new();

    protected AiKit Ai => new(Factory.Services, Clock);

    protected CleanupSeed Seed => new(Factory.Services, Clock);

    // False for a fixture that checks what gets queued: without the worker, a queued row stays Queued until the test reads it.
    protected virtual bool RunsCleanupWorker => true;

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.RemoveAll<ILlmSettings>();
        services.AddSingleton<ILlmSettings>(Settings);
        if (!RunsCleanupWorker)
        {
            foreach (var worker in services.Where(d => d.ServiceType == typeof(IHostedService) && d.ImplementationType == typeof(CleanupWorker)).ToList())
            {
                services.Remove(worker);
            }
        }
    };

    [SetUp]
    public async Task ResetSettings()
    {
        Settings.Setup = FakeLlmSettings.Ready();
        await Ai.SetUpDefaultAsync();
    }

    protected Task<Guid> UploadAsync(HttpClient? client = null, string text = "hello there world")
        => UploadAsync(client, [new SegmentInput(0, 4200, text)]);

    protected async Task<Guid> UploadAsync(HttpClient? client, SegmentInput[] segments)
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
            segments);
        var response = await (client ?? Client).PostAsJsonAsync("/api/recordings", request);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
    }
}
