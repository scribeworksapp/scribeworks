using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Ai.Catalog;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Ai.Api;
using ScribeWorks.WebApi.Tests.Ai.Kit;

namespace ScribeWorks.WebApi.Tests.Ai.Providers;

[TestFixture]
public class ProviderAdminTests : AiApiFixture
{
    private const string URL = "/api/settings/ai/providers";

    private const string SECRET = "sk-or-secret-abcd1234";

    private readonly RecordingCatalog _catalog = new();

    protected override Dictionary<string, string?> ExtraConfig => new() { [LlmSetup.BASE_URL_KEY] = "http://localhost:1/v1" };

    protected override Action<IServiceCollection>? ConfigureTestServices => services => services.AddSingleton<IModelCatalog>(_catalog);

    private IProviderStore Store => Factory.Services.GetRequiredService<IProviderStore>();

    private static object Local(string baseUrl = "http://10.0.4.12:11434", object[]? models = null) => new
    {
        kind = "local",
        name = "Office GPU",
        baseUrl,
        apiKey = (string?)null,
        where = "local",
        models = models ?? [new { modelId = "qwen3:14b", contextTokens = 40960 }, new { modelId = "gemma3:12b", contextTokens = 131072 }],
    };

    private static object OpenRouter(object[]? models = null, string key = SECRET) => new
    {
        kind = "openrouter",
        name = "OpenRouter",
        baseUrl = "https://ignored.example.test",
        apiKey = key,
        where = "cloud",
        models = models ?? [],
    };

    [SetUp]
    public void ResetCatalog() => _catalog.Reset();

    [Test]
    public async Task Add_WhenLocal_ShouldStoreTickedModelsAndMarkLocal()
    {
        var response = await Client.PostAsJsonAsync(URL, Local());

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = (await response.Content.ReadFromJsonAsync<ProviderView>())!;
        view.Where.ShouldBe("local");
        view.Kind.ShouldBe("local");
        view.ModelCount.ShouldBe(2);
        view.Models.Select(m => m.ModelId).ShouldBe(["gemma3:12b", "qwen3:14b"]);
        var row = (await Ai.ReadProviderAsync(view.Id))!;
        row.Where.ShouldBe(ModelWhere.Local);
        row.BaseUrl.ShouldBe("http://10.0.4.12:11434");
        (await Ai.ReadModelAsync(view.Id, "qwen3:14b"))!.ContextTokens.ShouldBe(40960);
    }

    [Test]
    public async Task Add_WhenInvalidUrl_Should400InvalidUrl()
    {
        var response = await Client.PostAsJsonAsync(URL, Local("ftp://nope"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("invalid_url");
    }

    [Test]
    public async Task Add_WhenNoModelsTicked_Should400NoModelsTicked()
    {
        var response = await Client.PostAsJsonAsync(URL, Local(models: []));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("no_models_ticked");
    }

    [Test]
    public async Task Add_WhenOpenRouterKeyRefused_Should400KeyRefused()
    {
        ProviderStubs.RespondKey(Llm, HttpStatusCode.Unauthorized, """{"error":{"code":401}}""");

        var response = await Client.PostAsJsonAsync(URL, OpenRouter());

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("key_refused");
        _catalog.Refreshed.ShouldBeEmpty();
    }

    [Test]
    public async Task Add_WhenOpenRouter_ShouldRefreshTheCatalog()
    {
        ProviderStubs.RespondKey(Llm, HttpStatusCode.OK);

        var response = await Client.PostAsJsonAsync(URL, OpenRouter());

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = (await response.Content.ReadFromJsonAsync<ProviderView>())!;
        _catalog.Refreshed.ShouldBe([view.Id]);
        view.Where.ShouldBe("cloud");
        view.Address.ShouldBe("openrouter.ai");
        view.CreditLabel.ShouldBe("$18.42 left");
        view.LimitLabel.ShouldBe("$25 monthly limit");
    }

    [Test]
    public async Task AddProvider_WhenOpenRouterWithNoModels_ShouldSucceed()
    {
        ProviderStubs.RespondKey(Llm, HttpStatusCode.OK);

        var response = await Client.PostAsJsonAsync(URL, OpenRouter(models: []));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Edit_WhenUnknown_Should404()
    {
        var response = await Client.PutAsJsonAsync($"{URL}/{Guid.NewGuid()}", Local());

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Edit_WhenEnvironmentProvider_Should409()
    {
        var response = await Client.PutAsJsonAsync($"{URL}/{LlmProviders.ENVIRONMENT_ID}", Local());

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("locked_by_environment");
    }

    [Test]
    public async Task Edit_WhenNoKeyIsTyped_ShouldKeepTheStoredKeyAndSwitchOffUntickedModels()
    {
        var provider = await Ai.ProviderAsync(p => p.Kind = ProviderKind.Custom, apiKey: "sk-keep-5678");
        await Ai.ModelAsync(provider.Id, "old-model");

        var response = await Client.PutAsJsonAsync($"{URL}/{provider.Id}", new
        {
            name = "Renamed",
            baseUrl = "https://api.example.test/v1",
            apiKey = (string?)null,
            where = "cloud",
            models = new[] { new { modelId = "new-model", contextTokens = 1000 } },
        });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await Store.GetAsync(provider.Id, CancellationToken.None))!.ApiKey.ShouldBe("sk-keep-5678");
        var row = (await Ai.ReadProviderAsync(provider.Id))!;
        row.Name.ShouldBe("Renamed");
        row.Where.ShouldBe(ModelWhere.Cloud);
        (await Ai.ReadModelAsync(provider.Id, "old-model"))!.Enabled.ShouldBeFalse();
        (await Ai.ReadModelAsync(provider.Id, "new-model"))!.Enabled.ShouldBeTrue();
    }

    [Test]
    public async Task Edit_WhenOpenRouter_ShouldKeepItsModelsEnabled()
    {
        var provider = await Ai.ProviderAsync(p => p.Kind = ProviderKind.OpenRouter, apiKey: SECRET);
        await Ai.ModelAsync(provider.Id, "anthropic/claude-haiku-5.5");

        var response = await Client.PutAsJsonAsync($"{URL}/{provider.Id}", new
        {
            name = "OpenRouter",
            baseUrl = "https://ignored.example.test",
            apiKey = (string?)null,
            where = "cloud",
            models = Array.Empty<object>(),
        });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await Ai.ReadModelAsync(provider.Id, "anthropic/claude-haiku-5.5"))!.Enabled.ShouldBeTrue();
    }

    [Test]
    public async Task Add_WhenOpenRouterKeyWorks_ShouldReportWorkingThroughHealth()
    {
        ProviderStubs.RespondKey(Llm, HttpStatusCode.OK);

        var response = await Client.PostAsJsonAsync(URL, OpenRouter());

        var view = (await response.Content.ReadFromJsonAsync<ProviderView>())!;
        var row = (await Ai.ReadProviderAsync(view.Id))!;
        row.Status.ShouldBe(ProviderStatus.Working);
        row.CheckedAt.ShouldNotBeNull();
    }

    [Test]
    public async Task Remove_WhenTaskUsesIt_Should409()
    {
        var provider = await Ai.ProviderAsync();
        var model = await Ai.ModelAsync(provider.Id);
        await Ai.TaskAsync(LlmTask.Summary, new ModelRef(provider.Id, model.ModelId));

        var response = await Client.DeleteAsync($"{URL}/{provider.Id}");

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("provider_in_use");
    }

    [Test]
    public async Task Remove_WhenEnvironmentProvider_Should409()
    {
        var response = await Client.DeleteAsync($"{URL}/{LlmProviders.ENVIRONMENT_ID}");

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("locked_by_environment");
    }

    [Test]
    public async Task Remove_ShouldSoftDelete()
    {
        var provider = await Ai.ProviderAsync();

        var response = await Client.DeleteAsync($"{URL}/{provider.Id}");

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await Ai.ReadProviderAsync(provider.Id))!.DeletedAt.ShouldBe(Clock.GetUtcNow());
        (await Store.GetAsync(provider.Id, CancellationToken.None)).ShouldBeNull();
    }

    [Test]
    public async Task Views_ShouldNeverHoldTheKey()
    {
        ProviderStubs.RespondKey(Llm, HttpStatusCode.OK);

        var response = await Client.PostAsJsonAsync(URL, OpenRouter());

        var text = await response.Content.ReadAsStringAsync();
        text.ShouldNotContain(SECRET);
        text.ShouldNotContain("secret");
        var view = System.Text.Json.JsonSerializer.Deserialize<ProviderView>(text, System.Text.Json.JsonSerializerOptions.Web)!;
        view.KeyLast4.ShouldBe("1234");
        var row = (await Ai.ReadProviderAsync(view.Id))!;
        row.ProtectedApiKey.ShouldNotBeNullOrEmpty();
        row.ProtectedApiKey.ShouldNotContain(SECRET);
        row.KeyLast4.ShouldBe("1234");
        (await Store.GetAsync(view.Id, CancellationToken.None))!.ToString().ShouldNotContain(SECRET);
        (await Store.GetAsync(view.Id, CancellationToken.None))!.ApiKey.ShouldBe(SECRET);
    }

    private sealed class RecordingCatalog : IModelCatalog
    {
        private readonly List<Guid> _refreshed = [];

        public IReadOnlyList<Guid> Refreshed => _refreshed;

        public void Reset() => _refreshed.Clear();

        public Task<PickerView> ListAsync(PickerQuery query) => throw new NotSupportedException();

        public Task RefreshAsync(Guid providerId, CancellationToken cancellationToken)
        {
            _refreshed.Add(providerId);
            return Task.CompletedTask;
        }
    }
}
