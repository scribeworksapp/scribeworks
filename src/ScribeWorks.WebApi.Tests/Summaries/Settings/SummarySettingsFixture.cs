using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Templates;

namespace ScribeWorks.WebApi.Tests.Summaries.Settings;

// Settings › Summaries on a real host: the "llm" socket is a FakeLlmHandler and the template seam is a double over seeded
// built-ins. Fixtures that need the environment variables set override ExtraConfig.
public abstract class SummarySettingsFixture : ApiTestFixture
{
    protected const string SETTINGS = "/api/settings/summaries";

    protected FakeLlmHandler Llm { get; } = new();

    protected FakeTemplateCatalog Catalog { get; } = new();

    protected IReadOnlyDictionary<string, Guid> BuiltInIds { get; private set; } = new Dictionary<string, Guid>();

    protected Guid MeetingId => BuiltInIds[BuiltInTemplates.MEETING];

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new() { ["llm"] = Llm };

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.RemoveAll<ITemplateCatalog>();
        services.AddSingleton<ITemplateCatalog>(Catalog);
    };

    [OneTimeSetUp]
    public async Task SeedBuiltIns()
    {
        BuiltInIds = await new SummarySeed(Factory.Services, Clock).BuiltInsAsync();
        Catalog.Use(BuiltInIds);
    }

    [SetUp]
    public void ResetFakeEndpoint()
    {
        Llm.ClearRequests();
        Llm.RespondOk("llama3.1:8b", "qwen2.5:7b");
    }

    protected static object AdminRequest(string? apiKey = null, string baseUrl = "https://openrouter.ai/api/v1", string model = "llama3.1:8b", int? timeoutSeconds = null) => new
    {
        baseUrl,
        apiKey,
        model,
        contextTokens = 8192,
        requestTimeoutSeconds = timeoutSeconds,
        autoSummarise = true,
        newPeopleMode = "detect",
        newPeopleTemplateId = (Guid?)null,
    };

    protected static object TestRequest(string? apiKey = null, string model = "llama3.1:8b", string baseUrl = "http://localhost:11434/v1", int? timeoutSeconds = null) => new
    {
        baseUrl,
        apiKey,
        model,
        contextTokens = 8192,
        requestTimeoutSeconds = timeoutSeconds,
    };
}
