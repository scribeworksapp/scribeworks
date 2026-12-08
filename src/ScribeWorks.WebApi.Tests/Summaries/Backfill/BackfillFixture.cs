using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.SummarySettings.Contracts;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.Pipeline;

namespace ScribeWorks.WebApi.Tests.Summaries.Backfill;

// Summarise all on a real host with the queue swapped for a double. Recordings are made over HTTP; summaries that already
// have text come from SummarySeed. A fixture's recordings stay for its tests, so tests compare counts before and after.
public abstract class BackfillFixture : ApiTestFixture
{
    protected const string BACKFILL = "/api/settings/summaries/backfill";

    private int _next;

    protected BackfillQueue Queue { get; } = new();

    protected FakeLlmSettings Settings { get; } = new();

    protected AiKit Ai => new(Factory.Services, Clock);

    protected SummarySeed Seed => new(Factory.Services, Clock);

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.RemoveAll<ISummaryQueue>();
        services.AddSingleton<ISummaryQueue>(Queue);
        services.RemoveAll<ILlmSettings>();
        services.AddSingleton<ILlmSettings>(Settings);
    };

    [SetUp]
    public async Task ResetDoubles()
    {
        Queue.Clear();
        Settings.Setup = FakeLlmSettings.Ready();
        await Ai.SetUpDefaultAsync();
    }

    protected Task<Guid> UploadAsync(DateTimeOffset recordedAt, int words = 120)
        => UploadTextAsync(recordedAt, string.Join(' ', Enumerable.Repeat("word", words)));

    protected async Task<Guid> UploadTextAsync(DateTimeOffset recordedAt, string text)
    {
        var request = new CreateRecordingRequest(
            "plaud",
            "Plaud NotePin",
            $"backfill-{Interlocked.Increment(ref _next)}",
            "Weekly planning",
            recordedAt,
            60_000,
            "Pixel 9",
            "en",
            "whisper-small",
            [new SegmentInput(0, 4200, text)]);
        var response = await Client.PostAsJsonAsync("/api/recordings", request);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
    }

    protected static async Task<BackfillStatusView> PostAsync(HttpClient client, string action)
    {
        var response = await client.PostAsJsonAsync(BACKFILL, new { action });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<BackfillStatusView>(System.Text.Json.JsonSerializerOptions.Web))!;
    }
}
