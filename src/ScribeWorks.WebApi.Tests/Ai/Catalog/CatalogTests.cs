using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Catalog;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Tests.Ai.Api;
using ScribeWorks.WebApi.Tests.Ai.Kit;

namespace ScribeWorks.WebApi.Tests.Ai.Catalog;

[TestFixture]
public class CatalogTests : AiApiFixture
{
    private const string MODELS_URL = "/api/settings/ai/models";

    [SetUp]
    public async Task EmptyTheCatalog()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.LlmModels.RemoveRange(db.LlmModels);
        db.LlmProviders.RemoveRange(db.LlmProviders);
        db.LlmSettings.RemoveRange(db.LlmSettings);
        await db.SaveChangesAsync();
    }

    [Test]
    public async Task List_ShouldPutLocalFirst()
    {
        var cloud = await Ai.ProviderAsync(p => { p.Name = "A Cloud"; p.Kind = ProviderKind.Custom; p.Where = ModelWhere.Cloud; });
        await Ai.ModelAsync(cloud.Id, "cloud-model");
        var local = await Ai.ProviderAsync(p => p.Name = "Z Office GPU");
        await Ai.ModelAsync(local.Id, "local-model");

        var groups = (await GetPickerAsync(MODELS_URL))["groups"]!.AsArray();

        groups.Select(g => g!["title"]!.GetValue<string>()).ShouldBe(["On your servers", "A Cloud"]);
        groups[0]!["rows"]![0]!["where"]!.GetValue<string>().ShouldBe("local");
    }

    [Test]
    public async Task List_WhenSwitchOn_ShouldHideModelsWithoutZdrAndCountThem()
    {
        await SeedOpenRouterAsync();
        await SetDenyDataCollectionAsync(true);

        var picker = await GetPickerAsync(MODELS_URL);

        SlugsOf(picker).ShouldBe(["anthropic/claude-haiku-5.5", "mistralai/mistral-small-3.2", "openrouter/auto"], ignoreOrder: true);
        picker["hiddenCount"]!.GetValue<int>().ShouldBe(1);
        picker["hiddenReason"]!.GetValue<string>().ShouldContain("keep the text");
        picker["showingLabel"]!.GetValue<string>().ShouldBe("Showing 3 of 3 · 1 hidden because their hosts keep the text");
        picker["counts"]!["cloud"]!.GetValue<int>().ShouldBe(3);
        picker["groups"]![0]!["title"]!.GetValue<string>().ShouldBe("OpenRouter · only hosts that don't keep the text");
    }

    [Test]
    public async Task List_WhenSwitchOff_ShouldShowThem()
    {
        await SeedOpenRouterAsync();
        await SetDenyDataCollectionAsync(false);

        var picker = await GetPickerAsync(MODELS_URL);

        SlugsOf(picker).ShouldContain("vendor/keeps-text");
        SlugsOf(picker).Count.ShouldBe(4);
        picker["hiddenCount"]!.GetValue<int>().ShouldBe(0);
        picker["hiddenReason"].ShouldBeNull();
        picker["groups"]![0]!["title"]!.GetValue<string>().ShouldBe("OpenRouter");
    }

    [Test]
    public async Task List_ShouldMarkSplitsUnderTheTaskNeed()
    {
        var local = await Ai.ProviderAsync();
        await Ai.ModelAsync(local.Id, "small", m => m.ContextTokens = 8192);
        await Ai.ModelAsync(local.Id, "just-enough", m => m.ContextTokens = 12_800);
        await Ai.ModelAsync(local.Id, "mid", m => m.ContextTokens = 16_000);

        var summary = RowsBySlug(await GetPickerAsync($"{MODELS_URL}?task=summary"));
        var cleanup = RowsBySlug(await GetPickerAsync($"{MODELS_URL}?task=cleanup"));

        summary["small"]["splits"]!.GetValue<bool>().ShouldBeTrue();
        summary["just-enough"]["splits"]!.GetValue<bool>().ShouldBeFalse();
        summary["mid"]["splits"]!.GetValue<bool>().ShouldBeFalse();
        cleanup["mid"]["splits"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task List_ShouldPriceOpenRouterPerMillion()
    {
        await SeedOpenRouterAsync();

        var rows = RowsBySlug(await GetPickerAsync($"{MODELS_URL}?task=summary"));

        rows["mistralai/mistral-small-3.2"]["inLabel"]!.GetValue<string>().ShouldBe("$0.075");
        rows["mistralai/mistral-small-3.2"]["outLabel"]!.GetValue<string>().ShouldBe("$0.20");
        rows["anthropic/claude-haiku-5.5"]["inLabel"]!.GetValue<string>().ShouldBe("$1.00");
        rows["anthropic/claude-haiku-5.5"]["outLabel"]!.GetValue<string>().ShouldBe("$5.00");
        rows["anthropic/claude-haiku-5.5"]["perHourLabel"]!.GetValue<string>().ShouldBe("$0.016");
        rows["openrouter/auto"]["inLabel"]!.GetValue<string>().ShouldBe("No price");
    }

    [Test]
    public async Task List_ShouldIgnoreUnknownSortAndMinContext()
    {
        var local = await Ai.ProviderAsync();
        await Ai.ModelAsync(local.Id, "tiny", m => m.ContextTokens = 2048);

        var picker = await GetPickerAsync($"{MODELS_URL}?sort=sideways&minContext=77&where=moon");

        SlugsOf(picker).ShouldBe(["tiny"]);
    }

    [Test]
    public async Task List_ShouldFilterByMinContextAndSort()
    {
        var local = await Ai.ProviderAsync();
        await Ai.ModelAsync(local.Id, "a-small", m => m.ContextTokens = 8192);
        await Ai.ModelAsync(local.Id, "b-mid", m => m.ContextTokens = 40_960);
        await Ai.ModelAsync(local.Id, "c-big", m => m.ContextTokens = 131_072);

        SlugsOf(await GetPickerAsync($"{MODELS_URL}?minContext=32000&sort=context")).ShouldBe(["c-big", "b-mid"]);
        SlugsOf(await GetPickerAsync($"{MODELS_URL}?sort=name")).ShouldBe(["a-small", "b-mid", "c-big"]);
    }

    [Test]
    public async Task List_ShouldLeaveOutGoneAndDisabledModelsAndRemovedProviders()
    {
        var local = await Ai.ProviderAsync();
        await Ai.ModelAsync(local.Id, "live");
        await Ai.ModelAsync(local.Id, "gone", m => m.GoneAt = Clock.GetUtcNow());
        await Ai.ModelAsync(local.Id, "off", m => m.Enabled = false);
        var removed = await Ai.ProviderAsync(p => p.DeletedAt = Clock.GetUtcNow());
        await Ai.ModelAsync(removed.Id, "orphan");

        SlugsOf(await GetPickerAsync(MODELS_URL)).ShouldBe(["live"]);
    }

    private async Task SeedOpenRouterAsync()
    {
        var provider = await Ai.ProviderAsync(
            p => { p.Name = "OpenRouter"; p.Kind = ProviderKind.OpenRouter; p.Where = ModelWhere.Cloud; p.BaseUrl = CatalogFixtures.OPENROUTER_URL; }, "sk-or-test-1234");
        CatalogFixtures.RespondHealthy(Llm);
        using var scope = Factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<IModelCatalog>().RefreshAsync(provider.Id, CancellationToken.None);
    }

    private async Task SetDenyDataCollectionAsync(bool value)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.LlmSettings.Add(new LlmSettingsRow { DenyDataCollection = value });
        await db.SaveChangesAsync();
    }

    private async Task<JsonNode> GetPickerAsync(string url)
    {
        var response = await Client.GetAsync(url);
        response.EnsureSuccessStatusCode();
        return (await AiApiTestData.JsonOf(response))!;
    }

    private static List<string> SlugsOf(JsonNode picker)
        => [.. picker["groups"]!.AsArray().SelectMany(g => g!["rows"]!.AsArray()).Select(r => r!["slug"]!.GetValue<string>())];

    private static Dictionary<string, JsonNode> RowsBySlug(JsonNode picker)
        => picker["groups"]!.AsArray().SelectMany(g => g!["rows"]!.AsArray()).ToDictionary(r => r!["slug"]!.GetValue<string>(), r => r!);
}
