using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Ai.Providers;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Ai.Api;

[TestFixture]
public class ProvidersContractTests : AiApiFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new() { ["SCRIBEWORKS_LLM_BASE_URL"] = "http://localhost:1/v1", ["SCRIBEWORKS_LLM_MODEL"] = "env-model" };

    [Test]
    public async Task Post_ShouldReturnTheGoldenShape()
    {
        ProviderStubs.RespondKey(Llm, HttpStatusCode.OK);
        var body = Golden.Load("ai/add-provider-request.json");
        body["kind"] = "openrouter";
        body["name"] = "OpenRouter";
        body["apiKey"] = "example-key-3f9a";
        body["where"] = "cloud";
        body["models"] = new JsonArray();

        var response = await Client.PostAsJsonAsync("/api/settings/ai/providers", body);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await AiApiTestData.JsonOf(response), "ai/provider.json");
    }

    [Test]
    public async Task Post_WhenUrlIsNotHttp_Should400InvalidUrl()
    {
        var body = Golden.Load("ai/add-provider-request.json");
        body["baseUrl"] = "not a url";

        var response = await Client.PostAsJsonAsync("/api/settings/ai/providers", body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("invalid_url");
    }

    [Test]
    public async Task Post_WhenNoModelIsTicked_Should400NoModelsTicked()
    {
        var body = Golden.Load("ai/add-provider-request.json");
        body["models"] = new JsonArray();

        var response = await Client.PostAsJsonAsync("/api/settings/ai/providers", body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("no_models_ticked");
    }

    [Test]
    public async Task Put_ShouldReturnTheGoldenShape()
    {
        var provider = await Ai.ProviderAsync(p =>
        {
            p.Kind = ProviderKind.Custom;
            p.LimitLabel = "$25 monthly limit";
        });

        var response = await Client.PutAsJsonAsync($"/api/settings/ai/providers/{provider.Id}", Golden.Load("ai/update-provider-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await AiApiTestData.JsonOf(response), "ai/provider.json");
    }

    [Test]
    public async Task SettingsView_AndProviderPut_ShouldReturnTheSameProviderView()
    {
        var provider = await Ai.ProviderAsync(p => p.Kind = ProviderKind.Custom);
        await Ai.ModelAsync(provider.Id, "unknown-window", m => m.ContextTokens = 0);
        var body = Golden.Load("ai/update-provider-request.json");
        body["models"] = new JsonArray(new JsonObject { ["modelId"] = "unknown-window", ["contextTokens"] = 0 });

        var put = await AiApiTestData.JsonOf(await Client.PutAsJsonAsync($"/api/settings/ai/providers/{provider.Id}", body));
        var settings = await AiApiTestData.JsonOf(await Client.GetAsync("/api/settings/ai"));

        var fromSettings = settings!["providers"]!.AsArray().Single(p => p!["id"]!.GetValue<Guid>() == provider.Id);
        fromSettings!.ToJsonString().ShouldBe(put!.ToJsonString());
        var model = put["models"]!.AsArray().Single()!;
        model["contextTokens"].ShouldBeNull();
        model["contextLabel"]!.GetValue<string>().ShouldBe("Unknown");
        model["splits"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task Put_WhenUnknown_Should404()
    {
        var response = await Client.PutAsJsonAsync($"/api/settings/ai/providers/{Guid.NewGuid()}", Golden.Load("ai/update-provider-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Put_WhenFromEnvironment_Should409LockedByEnvironment()
    {
        var response = await Client.PutAsJsonAsync($"/api/settings/ai/providers/{LlmProviders.ENVIRONMENT_ID}", Golden.Load("ai/update-provider-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("locked_by_environment");
    }

    [Test]
    public async Task Delete_ShouldReturn204()
    {
        var provider = await Ai.ProviderAsync();

        var response = await Client.DeleteAsync($"/api/settings/ai/providers/{provider.Id}");

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
    }

    [Test]
    public async Task Delete_WhenUnknown_Should404()
    {
        var response = await Client.DeleteAsync($"/api/settings/ai/providers/{Guid.NewGuid()}");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Delete_WhenFromEnvironment_Should409LockedByEnvironment()
    {
        var response = await Client.DeleteAsync($"/api/settings/ai/providers/{LlmProviders.ENVIRONMENT_ID}");

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("locked_by_environment");
    }

    [Test]
    public async Task Delete_WhenATaskUsesIt_Should409ProviderInUse()
    {
        var provider = await Ai.ProviderAsync();
        var model = await Ai.ModelAsync(provider.Id);
        await Ai.TaskAsync(LlmTask.Default, new ModelRef(provider.Id, model.ModelId));

        var response = await Client.DeleteAsync($"/api/settings/ai/providers/{provider.Id}");

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("provider_in_use");
    }

    [Test]
    public async Task Discover_ShouldReturnTheGoldenShape()
    {
        ProviderStubs.RespondOllama(Llm, ("gemma3:12b", 8_100_000_000, 131072, ["completion"]), ("nomic-embed-text", 300_000_000, 8192, ["embedding"]));

        var response = await Client.PostAsJsonAsync("/api/settings/ai/discover", Golden.Load("ai/discover-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await AiApiTestData.JsonOf(response), "ai/discovery-ollama.json");
    }

    [Test]
    public async Task CheckKey_ShouldReturnTheGoldenShape()
    {
        ProviderStubs.RespondKey(Llm, HttpStatusCode.OK);

        var response = await Client.PostAsJsonAsync("/api/settings/ai/openrouter/check", Golden.Load("ai/key-check-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await AiApiTestData.JsonOf(response), "ai/key-check.json");
    }

    [Test]
    public async Task Post_WhenOpenRouterKeyIsRefused_Should400KeyRefused()
    {
        ProviderStubs.RespondKey(Llm, HttpStatusCode.Unauthorized, "{}");
        var body = Golden.Load("ai/add-provider-request.json");
        body["kind"] = "openrouter";
        body["apiKey"] = "example-key-3f9a";
        body["models"] = new JsonArray();

        var response = await Client.PostAsJsonAsync("/api/settings/ai/providers", body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("key_refused");
    }

    [Test]
    public async Task CheckKey_WhenRefused_Should400KeyRefused()
    {
        ProviderStubs.RespondKey(Llm, HttpStatusCode.Unauthorized, "{}");

        var response = await Client.PostAsJsonAsync("/api/settings/ai/openrouter/check", Golden.Load("ai/key-check-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("key_refused");
    }

    [Test]
    public async Task Discover_WhenUnreachable_Should400Unreachable()
    {
        Llm.Respond = _ => throw new HttpRequestException("refused");

        var response = await Client.PostAsJsonAsync("/api/settings/ai/discover", Golden.Load("ai/discover-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("unreachable");
    }

    [Test]
    public async Task Discover_WhenNoModelList_Should400NoModelList()
    {
        Llm.Respond = _ => ScribeWorks.WebApi.Tests.Summaries.Settings.FakeLlmHandler.Json(HttpStatusCode.NotFound, "{}");

        var response = await Client.PostAsJsonAsync("/api/settings/ai/discover", Golden.Load("ai/discover-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("no_model_list");
    }
}
