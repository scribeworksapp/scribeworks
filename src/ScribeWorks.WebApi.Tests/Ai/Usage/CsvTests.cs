using System.Net;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Tests.Ai.Api;
using ScribeWorks.WebApi.Tests.Ai.Kit;

namespace ScribeWorks.WebApi.Tests.Ai.Usage;

[TestFixture]
public class CsvTests : AiApiFixture
{
    private const string MEMBER = "usage-csv-member@example.test";
    private int _next;
    private Guid _provider;
    private HttpClient _member = null!;

    [OneTimeSetUp]
    public async Task CreateMember()
    {
        _member = ClientFor(await TestUsers.ApprovedAsync(MEMBER));
        _provider = (await Ai.ProviderAsync()).Id;
    }

    [OneTimeTearDown]
    public void DisposeMember() => _member.Dispose();

    [Test]
    public async Task Csv_ShouldMatchTheGoldenHeader()
    {
        var recording = await AiApiTestData.CreateRecordingAsync(Client, $"usage-csv-{Interlocked.Increment(ref _next)}");
        await UsageTestData.CallAsync(Ai, _provider, recording, UsageTestData.On(2025, 3, 4), input: 14_210, output: 812, cost: 0.018m, byFallback: true, providerName: "Office, GPU");

        var lines = await LinesAsync(Client, "2025-03");

        lines[0].ShouldBe(UsageCsv.HEADER);
        lines.Count.ShouldBe(2);
        lines[1].ShouldBe($"2025-03-04T12:00:00Z,{recording},summary,run,admin,\"Office, GPU\",llama3.1:8b,cloud,14210,812,0.018,reported,true,");
    }

    [Test]
    public async Task Csv_ForATranscription_ShouldEndWithTheAudioItCovered()
    {
        var recording = await AiApiTestData.CreateRecordingAsync(Client, $"usage-csv-{Interlocked.Increment(ref _next)}");
        await Ai.CallAsync(TranscriptionUsage.SERVER_PROVIDER_ID, c =>
        {
            c.RecordingId = recording;
            c.At = UsageTestData.On(2025, 5, 4);
            c.Task = LlmTask.Transcription;
            c.ProviderName = "This server";
            c.ModelId = "whisper-small";
            c.Where = ModelWhere.Local;
            c.InputTokens = 0;
            c.OutputTokens = 0;
            c.CostUsd = 0m;
            c.CostSource = CostSource.Free;
            c.AudioMs = 1_873_000;
        });

        var lines = await LinesAsync(Client, "2025-05");

        lines[1].ShouldBe($"2025-05-04T12:00:00Z,{recording},transcription,run,admin,This server,whisper-small,local,0,0,0,free,false,1873000");
    }

    [Test]
    public async Task Csv_WhenMember_ShouldHoldOnlyTheirCalls()
    {
        var mine = await AiApiTestData.CreateRecordingAsync(_member, $"usage-csv-{Interlocked.Increment(ref _next)}");
        var theirs = await AiApiTestData.CreateRecordingAsync(Client, $"usage-csv-{Interlocked.Increment(ref _next)}");
        var day = UsageTestData.On(2025, 4, 4);
        await UsageTestData.CallAsync(Ai, _provider, mine, day, LlmTask.Cleanup, cost: 0m, where: ModelWhere.Local);
        await UsageTestData.CallAsync(Ai, _provider, theirs, day);
        await UsageTestData.CallAsync(Ai, _provider, theirs, day, kind: LlmCallKind.Test);

        var lines = await LinesAsync(_member, "2025-04");

        lines.Count.ShouldBe(2);
        lines[1].ShouldContain(mine.ToString());
        lines[1].ShouldContain(",cleanup,run,usage-csv-member,");
        lines.ShouldNotContain(l => l.Contains(theirs.ToString()));
    }

    private static async Task<List<string>> LinesAsync(HttpClient client, string month)
    {
        var response = await client.GetAsync($"/api/settings/usage.csv?month={month}");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await response.Content.ReadAsStringAsync()).Split('\n', StringSplitOptions.RemoveEmptyEntries).ToList();
    }
}
