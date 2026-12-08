using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.Pipeline;

namespace ScribeWorks.WebApi.Tests.Ai.Routing;

[TestFixture]
public class RouterTests : AiApiFixture
{
    private ILlmRouter Router => Factory.Services.GetRequiredService<ILlmRouter>();

    // One database per class: start every test with no task settings.
    [SetUp]
    public async Task ClearTaskSettings()
    {
        foreach (var task in Enum.GetValues<LlmTask>())
        {
            await Ai.TaskAsync(task, null);
        }
    }

    [Test]
    public async Task Route_WhenTaskUnset_ShouldUseDefault()
    {
        var (provider, _) = await SeedAsync("default-model");
        await Ai.TaskAsync(LlmTask.Default, new ModelRef(provider.Id, "default-model"));
        await Ai.TaskAsync(LlmTask.Summary, null);

        var route = await Router.RouteAsync(LlmTask.Summary, null, CancellationToken.None);

        route.ShouldNotBeNull();
        route.Task.ShouldBe(LlmTask.Summary);
        route.Primary.Ref.ShouldBe(new ModelRef(provider.Id, "default-model"));
        route.Primary.Endpoint.ProviderId.ShouldBe(provider.Id);
    }

    [Test]
    public async Task Route_ShouldIncludeTheFallback()
    {
        var (provider, _) = await SeedAsync("main", "backup");
        await Ai.TaskAsync(LlmTask.Cleanup, new ModelRef(provider.Id, "main"), new ModelRef(provider.Id, "backup"));

        var route = await Router.RouteAsync(LlmTask.Cleanup, null, CancellationToken.None);

        route.ShouldNotBeNull();
        route.Primary.Ref.ModelId.ShouldBe("main");
        route.Fallback.ShouldNotBeNull().Ref.ModelId.ShouldBe("backup");
    }

    [Test]
    public async Task Route_WhenOverride_ShouldUseItWithoutFallback()
    {
        var (provider, _) = await SeedAsync("main", "backup", "picked");
        await Ai.TaskAsync(LlmTask.Summary, new ModelRef(provider.Id, "main"), new ModelRef(provider.Id, "backup"));

        var route = await Router.RouteAsync(LlmTask.Summary, new ModelRef(provider.Id, "picked"), CancellationToken.None);

        route.ShouldNotBeNull();
        route.Primary.Ref.ModelId.ShouldBe("picked");
        route.Fallback.ShouldBeNull();
    }

    [Test]
    public async Task Route_WhenOverrideDoesNotResolve_ShouldReturnNullInsteadOfTheDefault()
    {
        var (provider, _) = await SeedAsync("main");
        await Ai.TaskAsync(LlmTask.Default, new ModelRef(provider.Id, "main"));

        (await Router.RouteAsync(LlmTask.Summary, new ModelRef(Guid.NewGuid(), "nope"), CancellationToken.None)).ShouldBeNull();
    }

    [Test]
    public async Task Route_WhenEnvironmentSet_ShouldLockDefault()
    {
        var (provider, _) = await SeedAsync("own");
        await Ai.TaskAsync(LlmTask.Default, new ModelRef(provider.Id, "own"));
        await Ai.TaskAsync(LlmTask.Cleanup, new ModelRef(provider.Id, "own"));
        var environment = new FakeLlmSettings { Setup = FakeLlmSettings.Default() with { Endpoint = new LlmEndpoint("https://env.example.test/v1", "env-key-1234", "env-model", 16000) } };
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { [LlmSetup.BASE_URL_KEY] = "https://env.example.test/v1" }).Build();
        var store = new ProviderStore(Factory.Services.GetRequiredService<IServiceScopeFactory>(), configuration, Factory.Services.GetRequiredService<IDataProtectionProvider>(), Clock);
        var router = new LlmRouter(environment, store, Factory.Services.GetRequiredService<IServiceScopeFactory>());

        var summary = await router.RouteAsync(LlmTask.Summary, null, CancellationToken.None);
        var cleanup = await router.RouteAsync(LlmTask.Cleanup, null, CancellationToken.None);

        summary.ShouldNotBeNull().Primary.Ref.ShouldBe(new ModelRef(LlmProviders.ENVIRONMENT_ID, "env-model"));
        summary.Primary.Endpoint.ProviderId.ShouldBe(LlmProviders.ENVIRONMENT_ID);
        summary.Fallback.ShouldBeNull();
        cleanup.ShouldNotBeNull().Primary.Ref.ModelId.ShouldBe("own");
    }

    [Test]
    public async Task Route_WhenNoDefault_ShouldReturnNull()
    {
        var (provider, _) = await SeedAsync("main");
        await Ai.TaskAsync(LlmTask.Summary, null);

        (await Router.RouteAsync(LlmTask.Summary, null, CancellationToken.None)).ShouldBeNull();
        provider.ShouldNotBeNull();
    }

    [Test]
    public async Task Route_WhenOnlyTheOldEndpointIsSet_ShouldReturnNull()
    {
        // Was Route_WhenOnlyTheOldEndpointIsSet_ShouldUseFromSetup: the endpoint form is retired (D17), so a task with no task setting has no model.
        var router = new LlmRouter(new FakeLlmSettings(), Factory.Services.GetRequiredService<IProviderStore>(), Factory.Services.GetRequiredService<IServiceScopeFactory>());
        await Ai.ClearTasksAsync();

        var route = await router.RouteAsync(LlmTask.Cleanup, null, CancellationToken.None);

        route.ShouldBeNull();
    }

    [Test]
    public async Task Route_WhenModelGone_ShouldPromoteNothingAndKeepTheFallback()
    {
        var (provider, _) = await SeedAsync("main", "backup");
        await Ai.ModelAsync(provider.Id, "gone-one", m => m.GoneAt = Clock.GetUtcNow());
        await Ai.TaskAsync(LlmTask.Summary, new ModelRef(provider.Id, "gone-one"), new ModelRef(provider.Id, "backup"));

        var route = await Router.RouteAsync(LlmTask.Summary, null, CancellationToken.None);

        route.ShouldNotBeNull();
        route.Primary.Ref.ModelId.ShouldBe("gone-one");
        route.Fallback.ShouldNotBeNull().Ref.ModelId.ShouldBe("backup");
        (await Router.ResolveAsync(new ModelRef(provider.Id, "gone-one"), CancellationToken.None)).ShouldBeNull();
    }

    [Test]
    public async Task Route_WhenLocalAddressHasNoV1_ShouldRouteToItsV1()
    {
        var provider = await Ai.ProviderAsync(p => p.BaseUrl = "http://host:11434");
        await Ai.ModelAsync(provider.Id, "local-v1");
        await Ai.TaskAsync(LlmTask.Default, new ModelRef(provider.Id, "local-v1"));

        var route = await Router.RouteAsync(LlmTask.Summary, null, CancellationToken.None);

        route.ShouldNotBeNull().Primary.Endpoint.BaseUrl.ShouldBe("http://host:11434/v1");
    }

    [Test]
    public async Task Route_WhenOpenRouter_ShouldCarryTheSwitchAndPrices()
    {
        var provider = await Ai.ProviderAsync(p =>
        {
            p.Kind = ProviderKind.OpenRouter;
            p.Where = ModelWhere.Cloud;
            p.BaseUrl = "https://openrouter.ai/api/v1";
        }, "sk-or-abcd");
        await Ai.ModelAsync(provider.Id, "vendor/model", m =>
        {
            m.PriceInPerMillion = 0.25m;
            m.PriceOutPerMillion = 2m;
        });
        await Ai.TaskAsync(LlmTask.Default, new ModelRef(provider.Id, "vendor/model"));

        var route = await Router.RouteAsync(LlmTask.Summary, null, CancellationToken.None);

        route.ShouldNotBeNull();
        route.Primary.Endpoint.IsOpenRouter.ShouldBeTrue();
        route.Primary.Endpoint.DenyDataCollection.ShouldBeTrue();
        route.Primary.Endpoint.ApiKey.ShouldBe("sk-or-abcd");
        route.Primary.Prices.ShouldBe(new ModelPrices(0.25m, 2m));
    }

    [Test]
    public async Task Resolve_WhenModelDisabledOrGone_ShouldReturnNull()
    {
        var provider = await Ai.ProviderAsync();
        await Ai.ModelAsync(provider.Id, "on");
        await Ai.ModelAsync(provider.Id, "off", m => m.Enabled = false);
        await Ai.ModelAsync(provider.Id, "gone", m => m.GoneAt = Clock.GetUtcNow());

        (await Router.ResolveAsync(new ModelRef(provider.Id, "on"), CancellationToken.None)).ShouldNotBeNull();
        (await Router.ResolveAsync(new ModelRef(provider.Id, "off"), CancellationToken.None)).ShouldBeNull();
        (await Router.ResolveAsync(new ModelRef(provider.Id, "gone"), CancellationToken.None)).ShouldBeNull();
        (await Router.ResolveAsync(new ModelRef(provider.Id, "never-listed"), CancellationToken.None)).ShouldBeNull();
        (await Router.ResolveAsync(new ModelRef(Guid.NewGuid(), "on"), CancellationToken.None)).ShouldBeNull();
    }

    private async Task<(Features.Ai.Data.LlmProvider Provider, string[] Models)> SeedAsync(params string[] models)
    {
        var provider = await Ai.ProviderAsync();
        foreach (var model in models)
        {
            await Ai.ModelAsync(provider.Id, model);
        }

        return (provider, models);
    }
}
