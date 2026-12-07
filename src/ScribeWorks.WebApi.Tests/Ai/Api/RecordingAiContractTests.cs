using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Kit;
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
    public async Task Get_WhenUnknown_Should404()
    {
        var response = await Client.GetAsync($"/api/recordings/{Guid.NewGuid()}/ai");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
