using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Ai.Data;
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
        // A broken provider, so the list has an element whose shape is checked: an empty array checks nothing.
        await Ai.ProviderAsync(p =>
        {
            p.Status = ProviderStatus.Unreachable;
            p.StatusSince = Clock.GetUtcNow();
        });

        var response = await Client.GetAsync("/api/settings/ai/alerts");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var json = await AiApiTestData.JsonOf(response);
        json!.AsArray().ShouldNotBeEmpty();
        ContractShape.AssertMatches(json, "ai/alerts.json");
    }
}
