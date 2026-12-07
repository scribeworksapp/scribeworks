using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Ai.Kit;

namespace ScribeWorks.WebApi.Tests.Ai.Data;

// The host has SCRIBEWORKS_LLM_* set, so the locked "From environment" provider is there for every test.
[TestFixture]
public class ProviderStoreTests : AiApiFixture
{
    private const string ENV_URL = "https://llm.example.test/v1/";

    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [LlmSetup.BASE_URL_KEY] = ENV_URL,
        [LlmSetup.API_KEY_KEY] = "env-secret-9876",
    };

    private IProviderStore Store => Factory.Services.GetRequiredService<IProviderStore>();

    [Test]
    public async Task ListAsync_WhenEnvironmentSet_ShouldIncludeLockedEnvironmentProvider()
    {
        var list = await Store.ListAsync(CancellationToken.None);

        var env = list.Single(p => p.Id == LlmProviders.ENVIRONMENT_ID);
        env.Name.ShouldBe("From environment");
        env.Kind.ShouldBe(ProviderKind.Custom);
        env.Where.ShouldBe(ModelWhere.Cloud);
        env.BaseUrl.ShouldBe("https://llm.example.test/v1");
        env.LockedByEnvironment.ShouldBeTrue();
        env.KeyLast4.ShouldBe("9876");
        (await Store.GetAsync(LlmProviders.ENVIRONMENT_ID, CancellationToken.None))!.ApiKey.ShouldBe("env-secret-9876");
    }

    [Test]
    public async Task GetAsync_ShouldUnsealTheKey()
    {
        var provider = await Ai.ProviderAsync(apiKey: "sk-or-abcd1234");

        var record = await Store.GetAsync(provider.Id, CancellationToken.None);

        record!.ApiKey.ShouldBe("sk-or-abcd1234");
        record.KeyLast4.ShouldBe("1234");
        record.LockedByEnvironment.ShouldBeFalse();
    }

    [Test]
    public async Task ListAsync_ShouldSkipSoftDeletedProviders()
    {
        var kept = await Ai.ProviderAsync(p => p.Name = "Kept");
        var removed = await Ai.ProviderAsync(p => p.DeletedAt = Clock.GetUtcNow());

        var list = await Store.ListAsync(CancellationToken.None);

        list.ShouldContain(p => p.Id == kept.Id);
        list.ShouldNotContain(p => p.Id == removed.Id);
        (await Store.GetAsync(removed.Id, CancellationToken.None)).ShouldBeNull();
    }

    [Test]
    public async Task ProviderRecord_ToString_ShouldNotContainTheKey()
    {
        var provider = await Ai.ProviderAsync(apiKey: "sk-or-topsecret-1234");

        var record = await Store.GetAsync(provider.Id, CancellationToken.None);

        record!.ApiKey.ShouldNotBeNull();
        record.ToString().ShouldNotContain("topsecret");
        record.ToString().ShouldNotContain("1234");
    }
}
