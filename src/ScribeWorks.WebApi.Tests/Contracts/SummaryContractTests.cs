using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Summaries.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Contracts;

public class SummaryContractTests
{
    [Test]
    public void SummaryCardReady_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<SummaryCardView>("summaries/summary-card-ready.json").ShouldNotBeNull();
    }

    [Test]
    public void SummaryCardReadyOwners_WhenRoundTripped_ShouldMatchGolden()
    {
        var actual = RoundTrip<SummaryCardView>("summaries/summary-card-ready-owners.json");
        actual!["sections"]!.AsArray().SelectMany(s => s!["items"]!.AsArray()).Count(i => i!["ownerSpeakerId"] != null).ShouldBe(1);
    }

    [Test]
    public void SummaryCardReadySuggested_WhenRoundTripped_ShouldMatchGolden()
    {
        var actual = RoundTrip<SummaryCardView>("summaries/summary-card-ready-suggested.json");
        actual!["suggestedTitle"]!.GetValue<string>().ShouldBe("Weekly planning: Android beta and the import bug");
    }

    [Test]
    public void SummaryCardReadyFixed_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<SummaryCardView>("summaries/summary-card-ready-fixed.json").ShouldNotBeNull();
    }

    [Test]
    public void SummaryCardEdited_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<SummaryCardView>("summaries/summary-card-edited.json").ShouldNotBeNull();
    }

    [Test]
    public void SummaryCardNotSure_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<SummaryCardView>("summaries/summary-card-not-sure.json").ShouldNotBeNull();
    }

    [Test]
    public void SummaryCardRegenerating_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<SummaryCardView>("summaries/summary-card-regenerating.json").ShouldNotBeNull();
    }

    [Test]
    public void SummaryCardRunning_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<SummaryCardView>("summaries/summary-card-running.json").ShouldNotBeNull();
    }

    [Test]
    public void SummaryCardFailed_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<SummaryCardView>("summaries/summary-card-failed.json").ShouldNotBeNull();
    }

    [Test]
    public void SummaryCardNone_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<SummaryCardView>("summaries/summary-card-none.json").ShouldNotBeNull();
    }

    [Test]
    public void SummaryCardNotSetUp_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<SummaryCardView>("summaries/summary-card-not-set-up.json").ShouldNotBeNull();
    }

    [Test]
    public void SummariseRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<SummariseRequest>("summaries/summarise-request.json").ShouldNotBeNull();
    }

    [Test]
    public void EditRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<EditSummaryRequest>("summaries/edit-request.json").ShouldNotBeNull();
    }

    [Test]
    public void SummaryVersions_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<SummaryVersionsView>("summaries/summary-versions.json").ShouldNotBeNull();
    }

    [Test]
    public void ErrorNotFound_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<ErrorResponse>("summaries/error-not-found.json").ShouldNotBeNull();
    }

    [Test]
    public void ErrorBadRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<ErrorResponse>("summaries/error-bad-request.json").ShouldNotBeNull();
    }

    [Test]
    public void RecordingPage_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<RecordingPageView>("recordings/recording-page.json").ShouldNotBeNull();
    }

    [Test]
    public void RecordingsPage_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<RecordingsPageView>("recordings/recordings-page.json").ShouldNotBeNull();
    }

    [Test]
    public void RecordingsPageEmpty_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<RecordingsPageView>("recordings/recordings-page-empty.json").ShouldNotBeNull();
    }

    [Test]
    public void SummaryCardNone_WhenComparedWithFullerCards_ShouldMatchEach()
    {
        // Nulls in a golden match anything, so the none card is the lenient shape the recording page embeds.
        var fullers = new[] { "ready", "ready-owners", "ready-suggested", "ready-fixed", "edited", "not-sure", "regenerating", "running", "failed", "not-set-up" };
        fullers.Length.ShouldBe(10);
        foreach (var fuller in fullers)
        {
            var card = Golden.Load($"summaries/summary-card-{fuller}.json");
            ContractShape.AssertMatches(card, "summaries/summary-card-none.json");
        }
    }

    /// <summary>Deserialises the golden file into its record, serialises it back and asserts the shape; returns the result.</summary>
    private static JsonNode? RoundTrip<T>(string goldenPath)
        where T : class
    {
        var record = Golden.Load(goldenPath).Deserialize<T>(JsonSerializerOptions.Web);
        record.ShouldNotBeNull();
        var actual = JsonSerializer.SerializeToNode(record, JsonSerializerOptions.Web);
        ContractShape.AssertMatches(actual, goldenPath);
        return actual;
    }
}
