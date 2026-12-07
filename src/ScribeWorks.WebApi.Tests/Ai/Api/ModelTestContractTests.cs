using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Ai.Api;

[TestFixture]
public class ModelTestContractTests : AiApiFixture
{
    [Test]
    public async Task Samples_ShouldReturnTheGoldenShape()
    {
        await AiApiTestData.CreateRecordingAsync(Client, "model-test-samples");

        var response = await Client.GetAsync("/api/settings/ai/samples");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await AiApiTestData.JsonOf(response), "ai/samples.json");
    }

    [Test]
    public async Task Test_ShouldReturnTheGoldenShape()
    {
        var provider = await Ai.ProviderAsync();
        var model = await Ai.ModelAsync(provider.Id);
        var recordingId = await AiApiTestData.CreateRecordingAsync(Client, "model-test-1");

        var response = await Client.PostAsJsonAsync("/api/settings/ai/models/test", new { model = new { providerId = provider.Id, modelId = model.ModelId }, task = "summary", recordingId });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await AiApiTestData.JsonOf(response), "ai/test-result.json");
    }

    [Test]
    public async Task Test_WhenModelUnknown_Should400UnknownModel()
    {
        var recordingId = await AiApiTestData.CreateRecordingAsync(Client, "model-test-2");

        var response = await Client.PostAsJsonAsync("/api/settings/ai/models/test", new { model = new { providerId = Guid.NewGuid(), modelId = "nope" }, task = "summary", recordingId });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("unknown_model");
    }

    [Test]
    public async Task Test_WhenRecordingUnknown_Should404()
    {
        var provider = await Ai.ProviderAsync();
        var model = await Ai.ModelAsync(provider.Id);

        var response = await Client.PostAsJsonAsync("/api/settings/ai/models/test", new { model = new { providerId = provider.Id, modelId = model.ModelId }, task = "summary", recordingId = Guid.NewGuid() });

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Test_WhenNoAnswer_Should400NoAnswer()
    {
        Llm.Respond = _ => ScribeWorks.WebApi.Tests.Summaries.Settings.FakeLlmHandler.Json(HttpStatusCode.OK, """{"choices":[{"message":{"role":"assistant","content":""}}]}""");
        var provider = await Ai.ProviderAsync();
        var model = await Ai.ModelAsync(provider.Id);
        var recordingId = await AiApiTestData.CreateRecordingAsync(Client, "model-test-3");

        var response = await Client.PostAsJsonAsync("/api/settings/ai/models/test", new { model = new { providerId = provider.Id, modelId = model.ModelId }, task = "summary", recordingId });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("no_answer");
    }
}
