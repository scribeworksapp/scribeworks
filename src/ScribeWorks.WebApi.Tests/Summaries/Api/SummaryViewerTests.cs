using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Summaries.Api;

// What someone a recording is shared with gets of its summary (C2, D16): the sections and Copy text, read-only.
[TestFixture]
public class SummaryViewerTests : SummaryApiFixture
{
    [Test]
    public async Task RecordingPage_WhenViewerOfReadySummary_ShouldGetSectionsAndCopyTextWithoutOwnerParts()
    {
        var (id, viewer) = await SharedReadyAsync("viewer-ready");

        var summary = (await BodyOf(await viewer.GetAsync($"/api/recordings/{id}")))["summary"]!;

        summary["state"]!.GetValue<string>().ShouldBe("ready");
        summary["overview"]!.GetValue<string>().ShouldBe("The team agreed to ship on Monday.");
        summary["sections"]!.AsArray().Count.ShouldBeGreaterThan(0);
        summary["copyText"]!.GetValue<string>().ShouldNotBeNullOrWhiteSpace();
        summary["details"].ShouldBeNull();
        summary["canSetUp"]!.GetValue<bool>().ShouldBeFalse();
        summary["pollAfterMs"].ShouldBeNull();
        summary["suggestedTitle"].ShouldBeNull();
    }

    [Test]
    public async Task RecordingPage_WhenViewerAndSummaryHasASuggestion_ShouldClearIt()
    {
        var (id, viewer) = await SharedReadyAsync("viewer-suggestion", new SpecVersion(MARKDOWN, SuggestedTitle: "Ship on Monday"));

        (await BodyOf(await Client.GetAsync($"/api/recordings/{id}")))["summary"]!["suggestedTitle"]!.GetValue<string>().ShouldBe("Ship on Monday");
        (await BodyOf(await viewer.GetAsync($"/api/recordings/{id}")))["summary"]!["suggestedTitle"].ShouldBeNull();
    }

    [Test]
    public async Task RecordingPage_WhenOwnerOfReadySummary_ShouldGetTheFullCard()
    {
        var id = await ReadyAsync("viewer-owner");

        var summary = (await BodyOf(await Client.GetAsync($"/api/recordings/{id}")))["summary"]!;

        summary["details"].ShouldNotBeNull();
        ContractShape.AssertMatches(summary, "summaries/summary-card-ready.json");
    }

    private async Task<(Guid Id, HttpClient Viewer)> SharedReadyAsync(string key, params SpecVersion[] versions)
    {
        var id = await ReadyAsync(key, versions);
        var email = $"{key}@example.test";
        await TestUsers.ApprovedAsync(email);
        var viewer = ClientFor(email);
        var found = await Client.GetFromJsonAsync<PeopleSearchView>($"/api/people?q={Uri.EscapeDataString(email)}");
        var userId = found!.People.Single(p => p.Email == email).UserId;
        (await Client.PostAsJsonAsync($"/api/recordings/{id}/sharing/people", new AddSharePeopleRequest([userId]))).EnsureSuccessStatusCode();
        return (id, viewer);
    }
}
