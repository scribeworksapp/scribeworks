using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Summaries.Templates;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Summaries.Pipeline;

// The job runner on a real host with the four seams around it swapped for doubles: settings, templates (the six built-ins),
// Detect and the engine. Recordings are made over HTTP with a queue double, so the real queue adds no rows; the summary row a
// job would have is seeded, and the result is read back with SummaryProbe.
public abstract class RunnerFixture : ApiTestFixture
{
    protected FakeLlmSettings Settings { get; } = new();

    protected FakeTemplateCatalog Catalog { get; } = new();

    protected FakeDetector Detector { get; } = new();

    protected FakeEngine Engine { get; } = new();

    protected IReadOnlyDictionary<string, Guid> Ids { get; private set; } = new Dictionary<string, Guid>();

    protected SummarySeed Seed { get; private set; } = null!;

    protected SummaryProbe Probe { get; private set; } = null!;

    protected AiKit Ai => new(Factory.Services, Clock);

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.RemoveAll<ISummaryQueue>();
        services.AddSingleton<ISummaryQueue>(new RecordingSummaryQueue());
        services.RemoveAll<ILlmSettings>();
        services.AddSingleton<ILlmSettings>(Settings);
        services.RemoveAll<ITemplateCatalog>();
        services.AddSingleton<ITemplateCatalog>(Catalog);
        services.RemoveAll<IDetector>();
        services.AddSingleton<IDetector>(Detector);
        services.RemoveAll<ISummaryEngine>();
        services.AddSingleton<ISummaryEngine>(Engine);
    };

    [OneTimeSetUp]
    public async Task SeedBuiltIns()
    {
        Seed = new SummarySeed(Factory.Services, Clock);
        Probe = new SummaryProbe(Factory.Services);
        Ids = await Seed.BuiltInsAsync();
        Catalog.Use(Ids);
    }

    [SetUp]
    public async Task ResetDoubles()
    {
        Settings.Setup = FakeLlmSettings.Default();
        await Ai.SetUpDefaultAsync(baseUrl: "https://example.com/v1");
        Detector.Reset();
        Engine.Reset();
    }

    protected Guid Id(string builtInKey) => Ids[builtInKey];

    protected static int VersionOf(string builtInKey) => BuiltInTemplates.All.Single(t => t.Key == builtInKey).ContentVersion;

    // A new person with a recording of their own and the summary row a queued job would have; the recording id comes back.
    protected async Task<(Guid RecordingId, HttpClient Person)> QueuedAsync(SummarySpec? spec = null, string? mode = null, string? fixedKey = null, string title = "Weekly planning")
    {
        var email = $"runner-{Guid.NewGuid():N}@example.test";
        var person = ClientFor(await TestUsers.ApprovedAsync(email));
        if (mode != null)
        {
            var chosen = await person.PutAsJsonAsync("/api/settings/summaries/mine", new { mode, templateId = fixedKey == null ? null : (Guid?)Id(fixedKey) });
            chosen.EnsureSuccessStatusCode();
        }

        var request = new CreateRecordingRequest(
            "plaud", "Plaud NotePin", Guid.NewGuid().ToString("N"), title,
            new DateTimeOffset(2026, 12, 5, 7, 15, 0, TimeSpan.FromHours(7)), 60_000, "Pixel 9", "en", "whisper-small",
            [new SegmentInput(0, 4200, "Okay, let's start with the roadmap."), new SegmentInput(4200, 9000, "Then the Android beta.")]);
        var response = await person.PostAsJsonAsync("/api/recordings", request);
        response.EnsureSuccessStatusCode();
        var id = (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
        await Seed.SummaryAsync(id, (spec ?? new SummarySpec()) with { State = SummaryState.Queued });
        return (id, person);
    }

    protected async Task RunAsync(Guid recordingId)
    {
        using var scope = Factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<ISummaryJobRunner>().RunAsync(recordingId, CancellationToken.None);
    }
}
