using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Tests.Ai.Api;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Ai.Providers;

[TestFixture]
public class DiscoveryTests : AiApiFixture
{
    private const string URL = "/api/settings/ai/discover";

    private const long GB = 1_000_000_000L;

    private static object Request(string baseUrl = "http://10.0.4.12:11434") => new { kind = "local", baseUrl };

    [Test]
    public async Task Discover_WhenOllama_ShouldReadSizesAndContext()
    {
        ProviderStubs.RespondOllama(Llm, ("gemma3:12b", 8_100_000_000, 131072, ["completion"]), ("qwen3:8b", 5_200_000_000, 8192, ["completion"]));

        var response = await Client.PostAsJsonAsync(URL, Request());

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = (await AiApiTestData.JsonOf(response))!;
        body["serverLabel"]!.GetValue<string>().ShouldBe("Ollama 0.9");
        body["summary"]!.GetValue<string>().ShouldBe("Found Ollama 0.9 with 2 models");
        var gemma = body["models"]!.AsArray().Single(m => m!["modelId"]!.GetValue<string>() == "gemma3:12b")!;
        gemma["sizeLabel"]!.GetValue<string>().ShouldBe("8.1 GB");
        gemma["contextTokens"]!.GetValue<int>().ShouldBe(131072);
        gemma["contextLabel"]!.GetValue<string>().ShouldBe("131k");
        gemma["splits"]!.GetValue<bool>().ShouldBeFalse();
        var small = body["models"]!.AsArray().Single(m => m!["modelId"]!.GetValue<string>() == "qwen3:8b")!;
        small["splits"]!.GetValue<bool>().ShouldBeTrue();
        small["note"]!.GetValue<string>().ShouldContain("split");
    }

    [Test]
    public async Task Discover_WhenAnOpenAiStyleServer_ShouldListNamesWithUnknownContext()
    {
        Llm.RespondOk("some-model");

        var response = await Client.PostAsJsonAsync(URL, Request("https://lm.example.test/v1"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var model = (await AiApiTestData.JsonOf(response))!["models"]![0]!;
        model["modelId"]!.GetValue<string>().ShouldBe("some-model");
        model["contextLabel"]!.GetValue<string>().ShouldBe("Unknown");
        model["canChat"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task Discover_WhenNoModelList_Should400NoModelList()
    {
        Llm.Respond = _ => FakeLlmHandler.Json(HttpStatusCode.NotFound, "{}");

        var response = await Client.PostAsJsonAsync(URL, Request());

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("no_model_list");
    }

    [Test]
    public async Task Discover_WhenUnreachable_Should400Unreachable()
    {
        Llm.Respond = _ => throw new HttpRequestException("refused");

        var response = await Client.PostAsJsonAsync(URL, Request());

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("unreachable");
    }

    [Test]
    public async Task Discover_WhenEmbeddingModel_ShouldMarkCantChat()
    {
        ProviderStubs.RespondOllama(Llm, ("nomic-embed-text", GB / 3, 8192, ["embedding"]));

        var response = await Client.PostAsJsonAsync(URL, Request());

        var model = (await AiApiTestData.JsonOf(response))!["models"]![0]!;
        model["canChat"]!.GetValue<bool>().ShouldBeFalse();
        model["splits"]!.GetValue<bool>().ShouldBeFalse();
        model["note"]!.GetValue<string>().ShouldBe("Not a chat model, can't be used");
    }

    [Test]
    public async Task Discover_WhenUrlIsNotHttp_Should400InvalidUrl()
    {
        var response = await Client.PostAsJsonAsync(URL, Request("not a url"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("invalid_url");
    }
}
