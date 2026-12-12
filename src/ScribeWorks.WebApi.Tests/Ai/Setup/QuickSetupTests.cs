using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Api;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Ai.Providers;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Setup;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Ai.Setup;

// POST /api/settings/ai/quick-setup (K6, D13, D21) on one host shared by the tests. Each test clears the AI rows first.
[TestFixture]
public class QuickSetupTests : AiApiFixture
{
    private const string LOCAL_URL = "http://10.0.4.12:11434";

    private IProviderStore Store => Factory.Services.GetRequiredService<IProviderStore>();

    [SetUp]
    public async Task ClearAiRows()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.LlmCalls.ExecuteDeleteAsync();
        await db.LlmTaskSettings.ExecuteDeleteAsync();
        await db.LlmModels.ExecuteDeleteAsync();
        await db.LlmProviders.ExecuteDeleteAsync();
        await db.LlmSettings.ExecuteDeleteAsync();
    }

    private async Task<List<string>> ProviderNamesAsync() => [.. (await Store.ListAsync(CancellationToken.None)).Select(p => p.Name)];

    private static async Task<JsonNode> OkAsync(HttpResponseMessage response)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await AiApiTestData.JsonOf(response))!;
    }

    [Test]
    public async Task QuickSetup_OpenRouter_AddsProviderAndSetsAllThreeTasks()
    {
        QuickSetupStubs.RespondOpenRouter(Llm);

        var body = await OkAsync(await SetupRoutes.QuickSetupAsync(Client, "openrouter", QuickSetupStubs.KEY, null));

        var providerId = Guid.Parse(body["provider"]!["id"]!.GetValue<string>());
        body["provider"]!["name"]!.GetValue<string>().ShouldBe("OpenRouter");
        body["cleanup"]!["modelId"]!.GetValue<string>().ShouldBe("google/gemini-3.1-flash-lite");
        body["summary"]!["modelId"]!.GetValue<string>().ShouldBe("anthropic/claude-haiku-5.5");
        body["summary"]!["label"]!.GetValue<string>().ShouldBe("Flash");
        (await Ai.ReadProviderAsync(providerId))!.DeletedAt.ShouldBeNull();
        (await Ai.ReadTaskAsync(LlmTask.Default))!.ModelId.ShouldBe("google/gemini-3.1-flash-lite");
        (await Ai.ReadTaskAsync(LlmTask.Cleanup))!.ModelId.ShouldBe("google/gemini-3.1-flash-lite");
        var summary = (await Ai.ReadTaskAsync(LlmTask.Summary))!;
        summary.ProviderId.ShouldBe(providerId);
        summary.ModelId.ShouldBe("anthropic/claude-haiku-5.5");
        var settings = await Client.GetFromJsonAsync<JsonNode>("/api/settings/ai");
        settings!["notSetUp"]!.GetValue<bool>().ShouldBeFalse();
        settings["denyDataCollection"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task QuickSetup_OpenRouter_RespectsPrivacyWhenPicking()
    {
        QuickSetupStubs.RespondOpenRouter(Llm, zdr: QuickSetupStubs.ZDR_ONLY_CHEAP);

        var body = await OkAsync(await SetupRoutes.QuickSetupAsync(Client, "openrouter", QuickSetupStubs.KEY, null));

        // No recommended model has a host that keeps no text, so the cheapest allowed one with a 32k window is picked for both.
        body["cleanup"]!["modelId"]!.GetValue<string>().ShouldBe("cheap/long");
        body["summary"]!["modelId"]!.GetValue<string>().ShouldBe("cheap/long");
    }

    [Test]
    public async Task QuickSetup_OpenRouterWithPrivacyOff_TakesRecommendedModelsAndSavesTheSwitch()
    {
        QuickSetupStubs.RespondOpenRouter(Llm, zdr: QuickSetupStubs.ZDR_ONLY_CHEAP);

        using var response = await Client.PostAsJsonAsync("/api/settings/ai/quick-setup", new { kind = "openrouter", apiKey = QuickSetupStubs.KEY, baseUrl = (string?)null, denyDataCollection = false });

        var body = await OkAsync(response);
        body["cleanup"]!["modelId"]!.GetValue<string>().ShouldBe("google/gemini-3.1-flash-lite");
        (await Client.GetFromJsonAsync<JsonNode>("/api/settings/ai"))!["denyDataCollection"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task QuickSetup_RefusedKey_Is400AndAddsNothing()
    {
        ProviderStubs.RespondKey(Llm, HttpStatusCode.Unauthorized, """{"error":{"code":401}}""");

        using var response = await SetupRoutes.QuickSetupAsync(Client, "openrouter", QuickSetupStubs.KEY, null);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "setup/error-key_refused.json", "apiKey");
        (await ProviderNamesAsync()).ShouldBeEmpty();
        (await Ai.ReadTaskAsync(LlmTask.Default)).ShouldBeNull();
    }

    [Test]
    public async Task QuickSetup_NoModels_Is400AndRemovesTheProvider()
    {
        QuickSetupStubs.RespondOpenRouter(Llm, zdr: """{"data":[]}""");

        using var response = await SetupRoutes.QuickSetupAsync(Client, "openrouter", QuickSetupStubs.KEY, null);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "setup/error-no_models.json");
        (await ProviderNamesAsync()).ShouldBeEmpty();
        (await Ai.ReadTaskAsync(LlmTask.Default)).ShouldBeNull();
        (await Ai.ReadTaskAsync(LlmTask.Summary)).ShouldBeNull();
        // The removed provider is soft-deleted, so a second try can add one.
        QuickSetupStubs.RespondOpenRouter(Llm);
        (await SetupRoutes.QuickSetupAsync(Client, "openrouter", QuickSetupStubs.KEY, null)).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task QuickSetup_Local_PicksTheFirstModel()
    {
        ProviderStubs.RespondOllama(
            Llm,
            ("qwen3:14b", 9_000_000_000, 40960, ["completion"]),
            ("a-embed", 1_000_000_000, 2048, ["embedding"]),
            ("gemma3:12b", 8_000_000_000, 131072, ["completion"]));

        var body = await OkAsync(await SetupRoutes.QuickSetupAsync(Client, "local", null, LOCAL_URL));

        var providerId = Guid.Parse(body["provider"]!["id"]!.GetValue<string>());
        body["provider"]!["name"]!.GetValue<string>().ShouldBe("Model server");
        body["cleanup"]!["modelId"]!.GetValue<string>().ShouldBe("gemma3:12b");
        body["summary"]!["modelId"]!.GetValue<string>().ShouldBe("gemma3:12b");
        body["summary"]!["providerId"]!.GetValue<string>().ShouldBe(providerId.ToString());
        (await Ai.ReadProviderAsync(providerId))!.Where.ShouldBe(ModelWhere.Local);
        foreach (var task in new[] { LlmTask.Default, LlmTask.Cleanup, LlmTask.Summary })
        {
            (await Ai.ReadTaskAsync(task))!.ModelId.ShouldBe("gemma3:12b");
        }
    }

    [Test]
    public async Task QuickSetup_LocalUnreachable_Is400()
    {
        Llm.Respond = _ => throw new HttpRequestException("connection refused");

        using var response = await SetupRoutes.QuickSetupAsync(Client, "local", null, LOCAL_URL);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "setup/error-unreachable.json", "baseUrl");
        (await ProviderNamesAsync()).ShouldBeEmpty();
    }

    [Test]
    public async Task QuickSetup_LocalWithNoChatModel_Is400NoModels()
    {
        ProviderStubs.RespondOllama(Llm, ("only-embed", 1_000_000_000, 2048, ["embedding"]));

        using var response = await SetupRoutes.QuickSetupAsync(Client, "local", null, LOCAL_URL);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "setup/error-no_models.json");
        (await ProviderNamesAsync()).ShouldBeEmpty();
    }

    [Test]
    public async Task QuickSetup_WhenProviderExists_Is409()
    {
        await Ai.ProviderAsync();

        using var response = await SetupRoutes.QuickSetupAsync(Client, "local", null, LOCAL_URL);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        await ContractErrors.AssertShapeAsync(response, "setup/error-already_set_up.json");
        (await ProviderNamesAsync()).Count.ShouldBe(1);
    }

    [Test]
    public async Task QuickSetup_ShouldMatchItsGoldenWithRealData()
    {
        QuickSetupStubs.RespondOpenRouter(Llm);

        using var response = await Client.PostAsJsonAsync("/api/settings/ai/quick-setup", Golden.Load("ai/quick-setup-request.json"));

        var body = await OkAsync(response);
        ContractShape.AssertMatches(body, "ai/quick-setup.json");
        body["cleanup"]!["providerId"]!.GetValue<string>().ShouldBe(body["provider"]!["id"]!.GetValue<string>());
    }
}
