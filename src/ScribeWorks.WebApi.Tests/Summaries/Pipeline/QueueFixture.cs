using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Summaries.Pipeline;
using ScribeWorks.WebApi.Tests.Ai.Kit;

namespace ScribeWorks.WebApi.Tests.Summaries.Pipeline;

// The real queue and worker on a real host, with the runner and the settings swapped for doubles. Recordings are made over
// HTTP (the upload hook enqueues), state is read back with SummaryProbe, and tests wait on the queue's idle awaitable.
public abstract class QueueFixture : ApiTestFixture
{
    private int _next;

    protected FakeJobRunner Runner { get; } = new();

    protected FakeLlmSettings Settings { get; } = new();

    protected AiKit Ai => new(Factory.Services, Clock);

    protected SummaryProbe Probe => new(Factory.Services);

    protected ISummaryQueue Queue => Factory.Services.GetRequiredService<ISummaryQueue>();

    protected override Action<IServiceCollection>? ConfigureTestServices => services => Swap(services, Runner, Settings);

    protected static void Swap(IServiceCollection services, FakeJobRunner runner, FakeLlmSettings settings)
    {
        services.RemoveAll<ISummaryJobRunner>();
        services.AddSingleton<ISummaryJobRunner>(provider =>
        {
            runner.Services = provider;
            return runner;
        });
        services.RemoveAll<ILlmSettings>();
        services.AddSingleton<ILlmSettings>(settings);
    }

    // Each test starts with summaries on, an endpoint set and nothing held.
    [SetUp]
    public async Task ResetDoubles()
    {
        Settings.Setup = FakeLlmSettings.Ready();
        await Ai.SetUpDefaultAsync();
        Runner.Release();
        await Factory.Services.GetRequiredService<SummaryWork>().WhenIdleAsync();
        Runner.Reset();
    }

    protected Task WhenIdleAsync() => Factory.Services.GetRequiredService<SummaryWork>().WhenIdleAsync();

    protected Task<Guid> UploadAsync(int words = 120) => UploadTextAsync(string.Join(' ', Enumerable.Repeat("word", words)), "en");

    protected async Task<Guid> UploadTextAsync(string text, string language)
    {
        var request = new CreateRecordingRequest(
            "plaud",
            "Plaud NotePin",
            $"queue-{Interlocked.Increment(ref _next)}",
            "Weekly planning",
            new DateTimeOffset(2026, 12, 5, 7, 15, 0, TimeSpan.FromHours(7)),
            60_000,
            "Pixel 9",
            language,
            "whisper-small",
            [new SegmentInput(0, 4200, text)]);
        var response = await Client.PostAsJsonAsync("/api/recordings", request);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
    }
}
