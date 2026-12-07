using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.SummaryTemplates;

namespace ScribeWorks.WebApi.Tests.Summaries.Api;

// The summary endpoints on a real host with the queue swapped for a double and the endpoint set up, so no row appears until a test seeds one.
public abstract class SummaryApiFixture : ApiTestFixture
{
    protected const string MARKDOWN = "## Overview\nThe team agreed to ship on Monday.\n## Decisions\n- Ship on Monday. [12:18]\n- **Marco:** Fix the bug. [11:20]\n";

    protected RecordingSummaryQueue Queue { get; } = new();

    protected FakeLlmSettings Llm { get; } = new();

    protected AiKit Ai => new(Factory.Services, Clock);

    protected SummarySeed Seed => new(Factory.Services, Clock);

    protected SummaryProbe Probe => new(Factory.Services);

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.RemoveAll<ISummaryQueue>();
        services.AddSingleton<ISummaryQueue>(Queue);
        services.RemoveAll<ILlmSettings>();
        services.AddSingleton<ILlmSettings>(Llm);
    };

    [SetUp]
    public async Task SetUpEndpoint()
    {
        Llm.Setup = FakeLlmSettings.SetUp;
        await Ai.SetUpDefaultAsync();
    }

    protected static string Url(Guid id, string tail = "") => $"/api/recordings/{id}/summary{tail}";

    protected static Task<Guid> CreateAsync(HttpClient client, string externalId, int words = 120)
        => CreateAsync(client, externalId, string.Join(' ', Enumerable.Repeat("word", words)));

    // A recording whose one segment says the given text.
    protected static async Task<Guid> CreateAsync(HttpClient client, string externalId, string text)
    {
        var request = new CreateRecordingRequest(
            "plaud",
            "Plaud NotePin",
            externalId,
            "Weekly planning",
            new DateTimeOffset(2026, 12, 3, 10, 0, 0, TimeSpan.FromHours(7)),
            1_915_000,
            "Pixel 9",
            "en",
            "whisper-small",
            [new SegmentInput(0, 4200, text)]);
        var response = await client.PostAsJsonAsync("/api/recordings", request);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
    }

    // A recording with a Ready summary of the given versions (the last is current).
    protected async Task<Guid> ReadyAsync(string externalId, params SpecVersion[] versions)
    {
        var id = await CreateAsync(Client, externalId);
        await Seed.SummaryAsync(id, new SummarySpec
        {
            TemplateId = Guid.NewGuid(),
            TemplateName = "Meeting",
            TemplateVersion = 1,
            Detected = true,
            DetectConfidence = 92,
            RunnerUpTemplateName = "1:1",
            RunnerUpConfidence = 5,
            SampleFromMs = 0,
            SampleToMs = 192_000,
            Versions = versions.Length > 0 ? versions : [new SpecVersion(MARKDOWN)],
        });
        return id;
    }

    protected static async Task<JsonNode> BodyOf(HttpResponseMessage response) => (await response.Content.ReadFromJsonAsync<JsonNode>())!;
}
