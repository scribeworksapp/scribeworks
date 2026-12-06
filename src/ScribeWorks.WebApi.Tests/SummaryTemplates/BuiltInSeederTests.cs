using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using ScribeWorks.WebApi.Features.Summaries.Templates;
using ScribeWorks.WebApi.Features.SummaryTemplates;
using ScribeWorks.WebApi.Tests.Summaries;

namespace ScribeWorks.WebApi.Tests.SummaryTemplates;

[TestFixture]
public class BuiltInSeederTests : TemplatesFixture
{
    private SummarySeed _seed = null!;

    [OneTimeSetUp]
    public void CreateSeed() => _seed = new SummarySeed(Factory.Services, Clock);

    [SetUp]
    public Task EmptyTheTable() => _seed.RemoveBuiltInsAsync();

    [Test]
    public async Task Seed_WhenEmpty_ShouldAddSixBuiltIns()
    {
        await RunSeederAsync();

        var server = (await Client.GetFromJsonAsync<JsonNode>(TEMPLATES))!["server"]!.AsArray();
        server.Select(r => r!["name"]!.GetValue<string>()).ShouldBe(BuiltInTemplates.All.Select(t => t.Name));
        server.ShouldAllBe(r => r!["kind"]!.GetValue<string>() == "builtIn" && !r["changed"]!.GetValue<bool>() && !r["updateAvailable"]!.GetValue<bool>());
        server.Single(r => r!["name"]!.GetValue<string>() == "General")!["isFallback"]!.GetValue<bool>().ShouldBeTrue();
        server.Single(r => r!["name"]!.GetValue<string>() == "Meeting")!["sectionsLabel"]!.GetValue<string>().ShouldBe("Overview · Key points · Decisions · Action items");
    }

    [Test]
    public async Task Seed_WhenRunTwice_ShouldNotAddDuplicates()
    {
        await RunSeederAsync();
        await RunSeederAsync();

        (await Client.GetFromJsonAsync<JsonNode>(TEMPLATES))!["server"]!.AsArray().Count.ShouldBe(6);
    }

    [Test]
    public async Task Seed_WhenBuiltInChanged_ShouldNotOverwriteAndFlagUpdate()
    {
        await RunSeederAsync();
        await _seed.EditBuiltInAsync(BuiltInTemplates.MEETING, t =>
        {
            t.Name = "Team sync";
            t.Changed = true;
            t.BuiltInContentVersion = 0;
        });

        await RunSeederAsync();

        var row = (await Client.GetFromJsonAsync<JsonNode>(TEMPLATES))!["server"]!.AsArray().Single(r => r!["name"]!.GetValue<string>() == "Team sync")!;
        row["changed"]!.GetValue<bool>().ShouldBeTrue();
        row["updateAvailable"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task Seed_WhenBuiltInUnchangedAndNewer_ShouldUpdateAndBumpVersion()
    {
        await RunSeederAsync();
        await _seed.EditBuiltInAsync(BuiltInTemplates.MEETING, t =>
        {
            t.Instructions = "Stale text from an older release.";
            t.BuiltInContentVersion = 0;
        });

        await RunSeederAsync();

        var meeting = BuiltInTemplates.All.Single(t => t.Key == BuiltInTemplates.MEETING);
        var editor = (await Client.GetFromJsonAsync<JsonNode>($"{TEMPLATES}/{await ServerIdAsync(Client, "Meeting")}"))!;
        editor["instructions"]!.GetValue<string>().ShouldBe(meeting.Instructions);
        editor["version"]!.GetValue<int>().ShouldBe(2);
        editor["changed"]!.GetValue<bool>().ShouldBeFalse();
    }

    private Task RunSeederAsync() => Factory.Services.GetServices<IHostedService>().OfType<BuiltInSeeder>().Single().StartAsync(CancellationToken.None);
}
