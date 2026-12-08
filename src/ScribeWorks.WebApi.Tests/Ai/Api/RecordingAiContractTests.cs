using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Ai.RecordingAi;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Ai.Api;

[TestFixture]
public class RecordingAiContractTests : AiApiFixture
{
    [Test]
    public async Task Get_ShouldReturnTheGoldenShape()
    {
        var recordingId = await AiApiTestData.CreateRecordingAsync(Client, "recording-ai-1");

        var response = await Client.GetAsync($"/api/recordings/{recordingId}/ai");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await AiApiTestData.JsonOf(response), "ai/recording-ai.json");
    }

    [Test]
    public async Task Get_WhenRunsExist_ShouldReturnTheGoldenShape()
    {
        var provider = await Ai.ProviderAsync(p => p.Name = "Office GPU");
        await Ai.ModelAsync(provider.Id);
        await Ai.TaskAsync(LlmTask.Summary, new ModelRef(provider.Id, AiKit.DEFAULT_MODEL_ID));
        var summaryRun = Guid.NewGuid();
        var recordingId = await AiApiTestData.CreateRecordingAsync(Client, "recording-ai-2");
        var seed = new RecordingAiSeed(Factory.Services, Clock);
        await seed.SummaryAsync(recordingId, [summaryRun], parts: 2);
        await seed.CleanupAsync(recordingId, null, waitingFor: provider.Id);
        await Ai.CallAsync(provider.Id, c => c.RunId = summaryRun);

        var response = await Client.GetAsync($"/api/recordings/{recordingId}/ai");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await AiApiTestData.JsonOf(response);
        ContractShape.AssertMatches(body, "ai/recording-ai-fallback-split.json");
        ContractShape.AssertMatches(body, "ai/recording-ai-waiting.json");
        body!["tasks"]!.AsArray().Count.ShouldBe(2);
    }

    [Test]
    public async Task Get_WhenUnknown_Should404()
    {
        var response = await Client.GetAsync($"/api/recordings/{Guid.NewGuid()}/ai");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
