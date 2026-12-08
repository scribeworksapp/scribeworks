using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Ai.Api;

[TestFixture]
public class ModelsContractTests : AiApiFixture
{
    [Test]
    public async Task Get_ShouldReturnTheGoldenShape()
    {
        var local = await Ai.ProviderAsync();
        await Ai.ModelAsync(local.Id, "qwen3:14b", m => m.ContextTokens = 40_960);
        var cloud = await Ai.ProviderAsync(Cloud);
        await Ai.ModelAsync(cloud.Id, "anthropic/claude-haiku-5.5", m =>
        {
            m.HasZdrHost = true;
            m.PriceInPerMillion = 1m;
            m.PriceOutPerMillion = 5m;
        });
        await Ai.ModelAsync(cloud.Id, "vendor/keeps-text-claude", m => m.PriceInPerMillion = 1m);
        var response = await Client.GetAsync("/api/settings/ai/models?task=summary&minContext=8000&sort=cheapest");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = (await AiApiTestData.JsonOf(response))!;
        ContractShape.AssertMatches(body, "ai/picker.json");
        body["groups"]!.AsArray().Count.ShouldBe(2);
    }

    private static void Cloud(LlmProvider provider)
    {
        provider.Name = "OpenRouter";
        provider.Kind = ProviderKind.OpenRouter;
        provider.Where = ModelWhere.Cloud;
    }
}
