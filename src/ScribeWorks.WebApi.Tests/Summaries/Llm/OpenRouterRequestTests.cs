using System.Net;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Summaries.Llm;

[TestFixture]
public class OpenRouterRequestTests
{
    private static async Task<JsonNode> SentAsync(LlmEndpoint endpoint)
    {
        var rig = new LlmClientRig();
        rig.Answer(HttpStatusCode.OK, FakeLlmHandler.CHAT_OK);
        await rig.Client.CompleteAsync(endpoint, LlmClientRig.Hello, CancellationToken.None);
        return JsonNode.Parse(rig.LastBody!)!;
    }

    [Test]
    public async Task Complete_WhenOpenRouterAndDenyOn_ShouldSendDataCollectionDenyAndZdr()
    {
        var body = await SentAsync(new LlmEndpoint(LlmClientRig.OPENROUTER_URL, "k", "m", 8192, IsOpenRouter: true, DenyDataCollection: true));

        body["provider"]!["data_collection"]!.GetValue<string>().ShouldBe("deny");
        body["provider"]!["zdr"]!.GetValue<bool>().ShouldBeTrue();
        body["usage"]!["include"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task Complete_WhenDenyOff_ShouldNotSendProvider()
    {
        var body = await SentAsync(new LlmEndpoint(LlmClientRig.OPENROUTER_URL, "k", "m", 8192, IsOpenRouter: true));

        body["provider"].ShouldBeNull();
        body["usage"]!["include"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task Complete_WhenNotOpenRouter_ShouldNotSendProviderOrUsage()
    {
        var body = await SentAsync(new LlmEndpoint(LlmClientRig.PLAIN_URL, null, "m", 8192, DenyDataCollection: true));

        body["provider"].ShouldBeNull();
        body["usage"].ShouldBeNull();
    }
}
