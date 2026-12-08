using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Templates;
using ScribeWorks.WebApi.Tests.Ai.Kit;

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
    public async Task ResetFakeEndpoint()
    {
        Llm.ClearRequests();
        Llm.RespondOk("llama3.1:8b", "qwen2.5:7b");
        await Ai.SetUpDefaultAsync();
    }

    protected AiKit Ai => new(Factory.Services, Clock);

    // The admin's PUT: only the auto switch and the default for new people. The model is set in Settings › AI.
    protected static object AdminRequest(bool autoSummarise = true) => new
    {
        autoSummarise,
        newPeopleMode = "detect",
        newPeopleTemplateId = (Guid?)null,
    };
}
