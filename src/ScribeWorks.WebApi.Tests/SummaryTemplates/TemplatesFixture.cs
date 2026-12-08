using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.SummaryTemplates;

// The templates API on a real host, where the engine and the settings are doubles. Everything else, including the built-in
// seeder and the catalog, is the production code.
public abstract class TemplatesFixture : RecordingsFixture
{
    protected const string TEMPLATES = "/api/summary-templates";

    protected FakeSummaryEngine Engine { get; } = new();

    protected FakeLlmSettings Settings { get; } = new();

    protected AiKit Ai => new(Factory.Services, Clock);

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.RemoveAll<ISummaryEngine>();
        services.AddSingleton<ISummaryEngine>(Engine);
        services.RemoveAll<ILlmSettings>();
        services.AddSingleton<ILlmSettings>(Settings);
    };

    [SetUp]
    public async Task ResetDoubles()
    {
        Engine.Markdown = FakeSummaryEngine.MARKDOWN;
        Engine.Failure = null;
        Engine.Parts = 2;
        Settings.Setup = FakeLlmSettings.SetUp;
        await Ai.SetUpDefaultAsync();
    }

    protected static object SaveBody(string name = "Customer call", string scope = "personal", string whenToUse = "Calls with a customer.", bool inDetect = true, string[]? headings = null, string instructions = "Keep their words.")
        => new
        {
            name,
            scope,
            whenToUse,
            inDetect,
            sections = (headings ?? ["Overview", "Their problems"]).Select(h => new { heading = h, instruction = $"About {h}." }).ToArray(),
            instructions,
        };

    protected static async Task<JsonNode> BodyOf(HttpResponseMessage response) => (await response.Content.ReadFromJsonAsync<JsonNode>())!;

    protected static async Task<JsonNode> CreateTemplateAsync(HttpClient client, object body)
    {
        var response = await client.PostAsJsonAsync(TEMPLATES, body);
        response.StatusCode.ShouldBe(System.Net.HttpStatusCode.Created);
        return await BodyOf(response);
    }

    // The id of the server row with this name, from the list the caller sees.
    protected static async Task<Guid> ServerIdAsync(HttpClient client, string name)
    {
        var page = (await client.GetFromJsonAsync<JsonNode>(TEMPLATES))!;
        return page["server"]!.AsArray().Single(row => row!["name"]!.GetValue<string>() == name)!["id"]!.GetValue<Guid>();
    }
}
