using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.Pipeline;

namespace ScribeWorks.WebApi.Tests.Ai.Routing;

[TestFixture]
public class InterimRouterTests : AiApiFixture
{
    private readonly FakeLlmSettings _settings = new();

    private InterimLlmRouter Router => new(_settings, Factory.Services.GetRequiredService<IProviderStore>(), Factory.Services.GetRequiredService<IServiceScopeFactory>());

    [Test]
    public async Task Route_ShouldRouteEveryTaskToTheOneEndpoint()
    {
        foreach (var task in Enum.GetValues<LlmTask>())
        {
            var route = await Router.RouteAsync(task, null, CancellationToken.None);

            route.ShouldNotBeNull();
            route.Task.ShouldBe(task);
            route.Fallback.ShouldBeNull();
            route.Primary.Endpoint.BaseUrl.ShouldBe(FakeLlmSettings.Endpoint.BaseUrl);
            route.Primary.Endpoint.Model.ShouldBe("test-model");
            route.Primary.Ref.ShouldBe(new ModelRef(LlmProviders.FROM_SETUP_ID, "test-model"));
            route.Primary.Endpoint.ProviderId.ShouldBe(LlmProviders.FROM_SETUP_ID);
            route.SmallestContextTokens.ShouldBe(8192);
        }
    }

    [Test]
    public async Task Route_WhenNotSetUp_ShouldReturnNull()
    {
        _settings.Setup = _settings.Setup with { Endpoint = null };

        (await Router.RouteAsync(LlmTask.Summary, null, CancellationToken.None)).ShouldBeNull();
    }

    [Test]
    public async Task Route_WhenOverride_ShouldUseTheResolvedModelWithoutFallback()
    {
        var provider = await Ai.ProviderAsync(p =>
        {
            p.Name = "Home GPU";
            p.Kind = ProviderKind.Local;
            p.Where = ModelWhere.Local;
        });
        await Ai.ModelAsync(provider.Id, "qwen3:8b", m =>
        {
            m.Label = "Qwen 3 8B";
            m.ContextTokens = 32768;
        });

        var route = await Router.RouteAsync(LlmTask.Summary, new ModelRef(provider.Id, "qwen3:8b"), CancellationToken.None);

        route.ShouldNotBeNull();
        route.Fallback.ShouldBeNull();
        route.Primary.Ref.ShouldBe(new ModelRef(provider.Id, "qwen3:8b"));
        route.Primary.Endpoint.Model.ShouldBe("qwen3:8b");
        route.Primary.Endpoint.ContextTokens.ShouldBe(32768);
        route.Primary.Endpoint.ProviderId.ShouldBe(provider.Id);
        route.Primary.Where.ShouldBe(ModelWhere.Local);
        route.Primary.ProviderName.ShouldBe("Home GPU");
        route.Primary.ModelLabel.ShouldBe("Qwen 3 8B");
    }

    [Test]
    public async Task Route_WhenOverrideDoesNotResolve_ShouldReturnNullInsteadOfTheDefault()
    {
        (await Router.RouteAsync(LlmTask.Summary, new ModelRef(Guid.NewGuid(), "nope"), CancellationToken.None)).ShouldBeNull();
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
}
