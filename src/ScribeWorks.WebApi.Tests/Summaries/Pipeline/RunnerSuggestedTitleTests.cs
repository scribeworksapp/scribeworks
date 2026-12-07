using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Tests.Summaries.Pipeline;

// C6: the card's suggestedTitle after the real runner has stored the model's title (D18, D19).
[TestFixture]
public class RunnerSuggestedTitleTests : RunnerFixture
{
    [Test]
    public async Task Card_WhenReadyOnAnUntouchedRecording_ShouldOfferTheSuggestedTitle()
    {
        Engine.SuggestedTitle = "Roadmap and Android beta";
        var (id, person) = await QueuedAsync(mode: "fixed", fixedKey: Features.Summaries.Templates.BuiltInTemplates.MEETING);

        await RunAsync(id);

        (await SuggestionAsync(person, id)).ShouldBe("Roadmap and Android beta");
    }

    [Test]
    public async Task Card_WhenTheSuggestionEqualsTheTitleIgnoringCase_ShouldBeNull()
    {
        Engine.SuggestedTitle = "  weekly PLANNING ";
        var (id, person) = await QueuedAsync(mode: "fixed", fixedKey: Features.Summaries.Templates.BuiltInTemplates.MEETING);

        await RunAsync(id);

        (await SuggestionAsync(person, id)).ShouldBeNull();
    }

    [Test]
    public async Task Card_WhenRenamed_ShouldBeNullAlsoAfterARegenerate()
    {
        Engine.SuggestedTitle = "Roadmap and Android beta";
        var (id, person) = await QueuedAsync(mode: "fixed", fixedKey: Features.Summaries.Templates.BuiltInTemplates.MEETING);
        await RunAsync(id);

        (await person.PatchAsJsonAsync($"/api/recordings/{id}", new { title = "My own title" })).EnsureSuccessStatusCode();

        (await SuggestionAsync(person, id)).ShouldBeNull();
        await RegenerateAsync(id);
        (await SuggestionAsync(person, id)).ShouldBeNull();
    }

    [Test]
    public async Task Card_WhenDismissed_ShouldBeNullAlsoAfterARegenerate()
    {
        Engine.SuggestedTitle = "Roadmap and Android beta";
        var (id, person) = await QueuedAsync(mode: "fixed", fixedKey: Features.Summaries.Templates.BuiltInTemplates.MEETING);
        await RunAsync(id);

        (await person.PostAsync($"/api/recordings/{id}/summary/title-suggestion/dismiss", content: null)).EnsureSuccessStatusCode();

        (await SuggestionAsync(person, id)).ShouldBeNull();
        await RegenerateAsync(id);
        (await SuggestionAsync(person, id)).ShouldBeNull();
    }

    private async Task RegenerateAsync(Guid id)
    {
        Engine.SuggestedTitle = "A different title";
        await RunAsync(id);
    }

    private static async Task<string?> SuggestionAsync(HttpClient person, Guid id)
        => (await person.GetFromJsonAsync<JsonNode>($"/api/recordings/{id}/summary"))!["suggestedTitle"]?.GetValue<string>();
}
