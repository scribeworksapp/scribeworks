using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using ScribeWorks.WebApi.Features.Summaries.Pipeline;

namespace ScribeWorks.WebApi.Tests.Summaries.Pipeline;

// SCR-1604: a recording that still has its automatic name takes the title of its summary; any other name is left alone.
[TestFixture]
public class RunnerTitleTests : RunnerFixture
{
    private const string AUTOMATIC = "Phone mic · 18 Dec 11:32";

    private const string SUGGESTED = "Roadmap and Android beta";

    [Test]
    public async Task Run_WhenTheNameIsAutomatic_ShouldRenameToTheSummarysTitle()
    {
        var (id, person) = await RecordingAsync(AUTOMATIC);

        await RunAsync(id, SUGGESTED);

        (await TitleAsync(person, id)).ShouldBe(SUGGESTED);
        (await SuggestionAsync(person, id)).ShouldBeNull();
    }

    [Test]
    public async Task Run_WhenRegenerated_ShouldKeepTheNameAndOfferTheNewTitle()
    {
        var (id, person) = await RecordingAsync(AUTOMATIC);
        await RunAsync(id, SUGGESTED);

        await RunAsync(id, "A different title");

        (await TitleAsync(person, id)).ShouldBe(SUGGESTED);
        (await SuggestionAsync(person, id)).ShouldBe("A different title");
    }

    [Test]
    public async Task Run_WhenSomeoneTypedTheName_ShouldKeepIt()
    {
        var (id, person) = await RecordingAsync("Standup");

        await RunAsync(id, SUGGESTED);

        (await TitleAsync(person, id)).ShouldBe("Standup");
    }

    [Test]
    public async Task Run_WhenRenamedToSomethingThatLooksAutomatic_ShouldKeepIt()
    {
        var (id, person) = await RecordingAsync("Standup");
        (await person.PatchAsJsonAsync($"/api/recordings/{id}", new { title = AUTOMATIC })).EnsureSuccessStatusCode();

        await RunAsync(id, SUGGESTED);

        (await TitleAsync(person, id)).ShouldBe(AUTOMATIC);
    }

    [Test]
    public async Task Run_WhenNotNowWasChosen_ShouldKeepTheAutomaticName()
    {
        var (id, person) = await RecordingAsync(AUTOMATIC);
        await DismissAsync(person, id);

        await RunAsync(id, SUGGESTED);

        (await TitleAsync(person, id)).ShouldBe(AUTOMATIC);
    }

    [TestCase(null)]
    [TestCase("Phone mic · 18 Dec 11:32")]
    [TestCase("Recorder · 18 Dec 11:32")]
    public async Task Run_WhenTheModelGivesNoRealTitle_ShouldKeepTheAutomaticName(string? suggested)
    {
        var (id, person) = await RecordingAsync(AUTOMATIC);

        await RunAsync(id, suggested);

        (await TitleAsync(person, id)).ShouldBe(AUTOMATIC);
    }

    [Test]
    public async Task Startup_WhenSummarisedBefore_ShouldRenameOnlyAutomaticNames()
    {
        var (automatic, person) = await SummarisedBeforeAsync(AUTOMATIC);
        var (typed, typedPerson) = await SummarisedBeforeAsync("Standup");
        var (dismissed, dismissedPerson) = await SummarisedBeforeAsync(AUTOMATIC);
        await DismissAsync(dismissedPerson, dismissed);

        await Factory.Services.GetServices<IHostedService>().OfType<SummaryTitlesStartup>().Single().StartAsync(CancellationToken.None);

        (await TitleAsync(person, automatic)).ShouldBe("Second title");
        (await TitleAsync(typedPerson, typed)).ShouldBe("Standup");
        (await TitleAsync(dismissedPerson, dismissed)).ShouldBe(AUTOMATIC);
    }

    private Task<(Guid RecordingId, HttpClient Person)> RecordingAsync(string title)
        => QueuedAsync(mode: "fixed", fixedKey: Features.Summaries.Templates.BuiltInTemplates.MEETING, title: title);

    // Two versions, so the current one's title has to win.
    private Task<(Guid RecordingId, HttpClient Person)> SummarisedBeforeAsync(string title)
        => QueuedAsync(
            new SummarySpec
            {
                Versions =
                [
                    new SpecVersion("## Overview\nFirst.\n", SuggestedTitle: "First title"),
                    new SpecVersion("## Overview\nSecond.\n", SuggestedTitle: "Second title"),
                ],
            },
            title: title);

    private Task RunAsync(Guid id, string? suggested)
    {
        Engine.SuggestedTitle = suggested;
        return RunAsync(id);
    }

    private static async Task DismissAsync(HttpClient person, Guid id)
        => (await person.PostAsync($"/api/recordings/{id}/summary/title-suggestion/dismiss", content: null)).EnsureSuccessStatusCode();

    private static async Task<string?> TitleAsync(HttpClient person, Guid id)
        => (await person.GetFromJsonAsync<JsonNode>($"/api/recordings/{id}"))!["title"]?.GetValue<string>();

    private static async Task<string?> SuggestionAsync(HttpClient person, Guid id)
        => (await person.GetFromJsonAsync<JsonNode>($"/api/recordings/{id}/summary"))!["suggestedTitle"]?.GetValue<string>();
}
