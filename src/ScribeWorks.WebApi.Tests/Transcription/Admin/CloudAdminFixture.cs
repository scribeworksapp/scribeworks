using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Transcription.Contracts;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Transcription.Admin;

// The host for the hosted side of the admin page and for what the phone may offer. The "llm" socket is a stub the test answers: the
// providers' lists never leave the machine. Each test starts with no providers, no consents, no offers and the cloud switch off.
public abstract class CloudAdminFixture : LocalAdminFixture
{
    protected const string KEY = "sk-test-key-do-not-leak-5678";

    protected const string OPENROUTER_BASE = "https://openrouter.ai/api/v1";

    protected const string CUSTOM_BASE = "https://speech.example.test/v1";

    protected FakeLlmHandler Llm { get; } = new();

    protected BeforeOfferUpdate BeforeOfferUpdate { get; } = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices?.Invoke(services);
        services.ConfigureDbContext<AppDbContext>(options => options.AddInterceptors(BeforeOfferUpdate));
    };

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new(base.NamedHandlers) { ["llm"] = Llm };

    [SetUp]
    public async Task ResetCloudAdmin()
    {
        Llm.ClearRequests();
        Llm.Respond = _ => FakeLlmHandler.Json(HttpStatusCode.OK, FakeLlmHandler.Models());
        await ChangeDbAsync(async db =>
        {
            await db.LlmCalls.ExecuteDeleteAsync();
            await db.LlmModels.ExecuteDeleteAsync();
            await db.LlmTaskSettings.ExecuteDeleteAsync();
            await db.LlmProviders.ExecuteDeleteAsync();
            await db.CloudSpeechConsents.ExecuteDeleteAsync();
            var settings = await db.ServerSettings.SingleAsync(s => s.Id == ServerSettings.ROW_ID);
            settings.CloudSpeechAllowed = false;
            settings.CloudSpeechChangedAt = null;
        });
    }

    protected Task<LlmProvider> OpenRouterAsync(Guid? id = null) => ProviderAsync(ProviderKind.OpenRouter, OPENROUTER_BASE, "OpenRouter", id);

    protected Task<LlmProvider> CustomAsync(string name = "Speech host", string baseUrl = CUSTOM_BASE) => ProviderAsync(ProviderKind.Custom, baseUrl, name, null);

    protected Task<LlmProvider> ProviderAsync(ProviderKind kind, string baseUrl, string name, Guid? id = null)
        => new AiKit(Factory.Services, Clock).ProviderAsync(
            p =>
            {
                p.Kind = kind;
                p.Where = kind == ProviderKind.Local ? ModelWhere.Local : ModelWhere.Cloud;
                p.BaseUrl = baseUrl;
                p.Name = name;
                if (id is { } fixedId)
                {
                    p.Id = fixedId;
                }
            },
            KEY);

    protected void ListIs(string json) => Llm.Respond = _ => FakeLlmHandler.Json(HttpStatusCode.OK, json);

    protected void ListIds(params string[] ids) => ListIs(FakeLlmHandler.Models(ids));

    protected Task<HttpResponseMessage> AllowCloudAsync(bool allowed) => Client.PutAsJsonAsync($"{ROUTE}/cloud-allowed", new SetCloudSpeechAllowedRequest(allowed));

    protected Task<HttpResponseMessage> AddAsync(Guid providerId, string modelId) => Client.PostAsJsonAsync($"{ROUTE}/cloud", new AddCloudSpeechModelRequest(providerId, modelId));

    protected Task<HttpResponseMessage> RemoveAsync(string modelRef) => Client.DeleteAsync($"{ROUTE}/cloud?ref={Uri.EscapeDataString(modelRef)}");

    protected Task<HttpResponseMessage> AvailableAsync(Guid providerId, HttpClient? client = null) => (client ?? Client).GetAsync($"{ROUTE}/cloud/available?providerId={providerId}");

    protected static async Task<JsonArray> ListOfAsync(HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonArray>())!;
    }

    protected static string Ref(Guid providerId, string modelId) => $"cloud/{providerId:N}/{modelId}";

    // The cloud model is added and offered, the way the admin does it.
    protected async Task AddOfferedAsync(Guid providerId, string modelId, bool isDefault = false)
    {
        (await AddAsync(providerId, modelId)).EnsureSuccessStatusCode();
        (await OfferAsync(Ref(providerId, modelId), true)).EnsureSuccessStatusCode();
        if (isDefault)
        {
            (await DefaultAsync(Ref(providerId, modelId))).EnsureSuccessStatusCode();
        }
    }

    // OpenRouter the way it answers: one list names the models and the companies behind them, the other has the prices.
    protected void OpenRouterIs(params (string Id, string Name, string Price)[] models)
        => OpenRouterIs(
            $$"""{"data":[{{string.Join(",", models.Select(m => $$"""{"id":"{{m.Id}}","name":"{{m.Name}}","endpoints":[{"provider_name":"Groq","provider_slug":"groq"},{"provider_name":"DeepInfra","provider_slug":"deepinfra"}]}"""))}}]}""",
            $$"""{"data":[{{string.Join(",", models.Select(m => $$"""{"id":"{{m.Id}}","name":"{{m.Name}}","pricing":{"prompt":"{{m.Price}}","completion":"0"} }"""))}}]}""");

    protected void OpenRouterIs(string speechList, string priceList)
        => Llm.Respond = request => FakeLlmHandler.Json(HttpStatusCode.OK, request.RequestUri!.AbsolutePath == "/api/v1/audio/transcriptions/models" ? speechList : priceList);
}
