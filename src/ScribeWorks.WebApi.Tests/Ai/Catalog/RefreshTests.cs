using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Ai.Catalog;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Ai.Catalog;

[TestFixture]
public class RefreshTests : AiApiFixture
{
    // Awaited inside the scope: returning the task would dispose the scope's DbContext while the refresh still runs.
    private async Task RefreshAsync(Guid providerId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<IModelCatalog>().RefreshAsync(providerId, CancellationToken.None);
    }

    [Test]
    public async Task Refresh_WhenModelDisappears_ShouldMarkGone()
    {
        var provider = await Ai.ProviderAsync();
        CatalogFixtures.RespondHealthy(Llm);
        await RefreshAsync(provider.Id);
        (await Ai.ReadModelAsync(provider.Id, "qwen3:8b"))!.GoneAt.ShouldBeNull();

        CatalogFixtures.RespondHealthy(Llm, FakeLlmHandler.Models("qwen3:14b"));
        Clock.Advance(TimeSpan.FromMinutes(10));
        await RefreshAsync(provider.Id);

        (await Ai.ReadModelAsync(provider.Id, "qwen3:8b"))!.GoneAt.ShouldBe(Clock.GetUtcNow());
        (await Ai.ReadModelAsync(provider.Id, "qwen3:14b"))!.GoneAt.ShouldBeNull();
    }

    [Test]
    public async Task Refresh_WhenLocalServerListsNoModels_ShouldMarkThemGoneAndStayWorking()
    {
        var provider = await Ai.ProviderAsync();
        CatalogFixtures.RespondHealthy(Llm);
        await RefreshAsync(provider.Id);
        (await Ai.ReadModelAsync(provider.Id, "qwen3:8b"))!.GoneAt.ShouldBeNull();

        CatalogFixtures.RespondHealthy(Llm, FakeLlmHandler.Models());
        Clock.Advance(TimeSpan.FromMinutes(1));
        await RefreshAsync(provider.Id);

        (await Ai.ReadModelAsync(provider.Id, "qwen3:8b"))!.GoneAt.ShouldBe(Clock.GetUtcNow());
        (await Ai.ReadProviderAsync(provider.Id))!.Status.ShouldBe(ProviderStatus.Working);
    }

    [Test]
    public async Task Refresh_WhenModelComesBack_ShouldClearGone()
    {
        var provider = await Ai.ProviderAsync();
        await Ai.ModelAsync(provider.Id, "qwen3:8b", m => m.GoneAt = Clock.GetUtcNow());
        CatalogFixtures.RespondHealthy(Llm);

        await RefreshAsync(provider.Id);

        (await Ai.ReadModelAsync(provider.Id, "qwen3:8b"))!.GoneAt.ShouldBeNull();
    }

    [Test]
    public async Task Refresh_ForOllama_ShouldReadContextAndServerLabel()
    {
        var provider = await Ai.ProviderAsync();
        CatalogFixtures.RespondHealthy(Llm);

        await RefreshAsync(provider.Id);

        var model = (await Ai.ReadModelAsync(provider.Id, "qwen3:14b"))!;
        model.ContextTokens.ShouldBe(40960);
        (await Ai.ReadProviderAsync(provider.Id))!.ServerLabel.ShouldBe("Ollama 0.9");
        model.PriceInPerMillion.ShouldBeNull();
        (await Ai.ReadProviderAsync(provider.Id))!.Status.ShouldBe(ProviderStatus.Working);
    }

    [Test]
    public async Task Refresh_ForOpenRouter_ShouldReadPricesAndZdr()
    {
        var provider = await Ai.ProviderAsync(
            CatalogFixtures.AsOpenRouter, "sk-or-test-1234");
        CatalogFixtures.RespondHealthy(Llm);

        await RefreshAsync(provider.Id);

        var priced = (await Ai.ReadModelAsync(provider.Id, "mistralai/mistral-small-3.2"))!;
        priced.PriceInPerMillion.ShouldBe(0.075m);
        priced.PriceOutPerMillion.ShouldBe(0.2m);
        priced.ContextTokens.ShouldBe(128000);
        priced.Label.ShouldBe("Mistral Small 3.2");
        priced.HasZdrHost.ShouldBeTrue();
        (await Ai.ReadModelAsync(provider.Id, "vendor/keeps-text"))!.HasZdrHost.ShouldBeFalse();
        (await Ai.ReadModelAsync(provider.Id, "openrouter/auto"))!.PriceInPerMillion.ShouldBeNull();
        Llm.Requests.ShouldContain("GET /api/v1/models Bearer sk-or-test-1234");
    }

    [Test]
    public async Task Refresh_WhenZdrListFails_ShouldKeepWhatIsStored()
    {
        var provider = await Ai.ProviderAsync(
            CatalogFixtures.AsOpenRouter);
        await Ai.ModelAsync(provider.Id, "vendor/keeps-text", m => m.HasZdrHost = true);
        Llm.Respond = request => request.RequestUri!.AbsolutePath == "/api/v1/models"
            ? FakeLlmHandler.Json(System.Net.HttpStatusCode.OK, CatalogFixtures.OPENROUTER_MODELS)
            : FakeLlmHandler.Json(System.Net.HttpStatusCode.InternalServerError, "{}");

        await RefreshAsync(provider.Id);

        (await Ai.ReadModelAsync(provider.Id, "vendor/keeps-text"))!.HasZdrHost.ShouldBeTrue();
        (await Ai.ReadProviderAsync(provider.Id))!.Status.ShouldBe(ProviderStatus.Working);
    }

    [Test]
    public async Task Refresh_WhenUnreachable_ShouldReportUnreachable()
    {
        var provider = await Ai.ProviderAsync();
        await Ai.ModelAsync(provider.Id, "qwen3:14b");
        Llm.Respond = _ => throw new HttpRequestException("connection refused");

        await RefreshAsync(provider.Id);

        (await Ai.ReadProviderAsync(provider.Id))!.Status.ShouldBe(ProviderStatus.Unreachable);
        (await Ai.ReadModelAsync(provider.Id, "qwen3:14b"))!.GoneAt.ShouldBeNull("an unreachable server says nothing about its models");
    }

    [Test]
    public async Task Refresh_WhenKeyRefused_ShouldReportKeyRefused()
    {
        var provider = await Ai.ProviderAsync(CatalogFixtures.AsCloudCustom, "sk-bad-0000");
        Llm.Respond = _ => FakeLlmHandler.Json(System.Net.HttpStatusCode.Unauthorized, "{}");

        await RefreshAsync(provider.Id);

        (await Ai.ReadProviderAsync(provider.Id))!.Status.ShouldBe(ProviderStatus.KeyRefused);
    }
}
