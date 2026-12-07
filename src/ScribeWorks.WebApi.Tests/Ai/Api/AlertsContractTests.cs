using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Ai.Api;

[TestFixture]
public class AlertsContractTests : AiApiFixture
{
    [Test]
    public async Task Get_ShouldReturnTheGoldenShape()
    {
        var response = await Client.GetAsync("/api/settings/ai/alerts");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await AiApiTestData.JsonOf(response), "ai/alerts.json");
    }
}
