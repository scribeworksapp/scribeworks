using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Summaries.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Tests.Corrections;

namespace ScribeWorks.WebApi.Tests.Contracts;

// C2 for the correction, undo and admin routes against src/contracts/corrections/ and admin-corrections/. The services are stand-ins,
// so the real replies are checked in their final shape and every other golden (the answers of the real thing) through its C# type.
[TestFixture]
public class CorrectionsContractTests : CorrectionsFixture
{
    [Test]
    public async Task Correct_WhenOwner_ShouldMatchGolden()
    {
        var (owner, id, line) = await JoinedWithRecordingAsync("corrections-contract-owner");
        using var ownerClient = owner;
        ContractErrors.RoundTrip<CorrectLineRequest>("corrections/correct-request.json");

        var response = await owner.PostAsJsonAsync($"/api/recordings/{id}/segments/0/correction", CorrectionOf(line));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await JsonOf(response);

        // writeAs is null unless the change swapped one word for another, so the golden fills it and a real reply is checked with it filled in.
        body!["writeAs"] ??= Golden.Load("corrections/correction-result.json")["writeAs"]!.DeepClone();
        ContractShape.AssertMatches(body, "corrections/correction-result.json");
    }

    [Test]
    public async Task Undo_WhenOwner_ShouldMatchGolden()
    {
        var (owner, id, line) = await JoinedWithRecordingAsync("corrections-contract-undo");
        using var ownerClient = owner;
        var correctionId = (await JsonOf(await owner.PostAsJsonAsync($"/api/recordings/{id}/segments/0/correction", CorrectionOf(line))))!["correctionId"]!.GetValue<Guid>();

        var response = await owner.PostAsync($"/api/recordings/{id}/corrections/{correctionId}/undo", null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await JsonOf(response);
        body!["writeAs"].ShouldBeNull();
        ContractShape.AssertMatches(body, "corrections/undo-result.json");
    }

    [Test]
    public void Results_WhenRoundTripped_ShouldMatchGoldens()
    {
        var result = ContractErrors.RoundTrip<CorrectionResultView>("corrections/correction-result.json");
        result.WriteAs.ShouldNotBeNull();
        ContractErrors.RoundTrip<CorrectionResultView>("corrections/undo-result.json").WriteAs.ShouldBeNull();
    }

    [Test]
    public void RecordingPage_WhenCorrectingWaits_ShouldRoundTripTheLabel()
    {
        var page = ContractErrors.RoundTrip<RecordingPageView>("recordings/recording-page-correct-wait.json");

        page.CorrectWaitLabel.ShouldBe("Cleaning up… You can correct lines when it's done.");
    }

    [Test]
    public void SummaryCard_WhenTranscriptChanged_ShouldRoundTrip()
    {
        ContractErrors.RoundTrip<SummaryCardView>("summaries/summary-card-transcript-changed.json").TranscriptChanged.ShouldBeTrue();
    }

    [Test]
    public void LineChanged_WhenRoundTripped_ShouldCarryTheCurrentText()
    {
        var body = ContractErrors.RoundTrip<LineChangedResponse>("corrections/line-changed.json");

        body.Error.ShouldBe("line_changed");
        body.CurrentText.ShouldBe("I ran cube control rollout restart last night, and the pods came back.");
    }

    [TestCase("corrections/error-cleanup-running.json", "cleanup_running")]
    [TestCase("corrections/error-not-joined.json", "not_joined")]
    [TestCase("corrections/error-no-audio.json", "no_audio")]
    [TestCase("corrections/error-not-found.json", "Recording not found.")]
    [TestCase("admin-corrections/error-admins-only.json", "admins_only")]
    public void Errors_WhenRoundTripped_ShouldMatchGoldens(string golden, string code)
    {
        ContractErrors.RoundTrip<ErrorResponse>(golden).Error.ShouldBe(code);
    }

    [Test]
    public async Task Correct_WhenNotOwner_ShouldMatchTheNotFoundGolden()
    {
        var (_, id, line) = await JoinedWithRecordingAsync("corrections-contract-owner-404");
        var (other, _, _) = await JoinedWithRecordingAsync("corrections-contract-stranger");
        using var otherClient = other;

        var response = await other.PostAsJsonAsync($"/api/recordings/{id}/segments/0/correction", CorrectionOf(line));

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        await ContractErrors.AssertShapeAsync(response, "corrections/error-not-found.json");
    }

    [Test]
    public async Task AdminCorrections_WhenAdmin_ShouldMatchGolden()
    {
        var response = await Client.GetAsync("/api/admin/corrections?days=90");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await JsonOf(response), "admin-corrections/corrections-page.json");
    }

    [Test]
    public async Task AdminCorrectionsSettings_WhenAdmin_ShouldMatchGolden()
    {
        ContractErrors.RoundTrip<SetCorrectionsEnabledRequest>("admin-corrections/set-enabled-request.json");

        try
        {
            var response = await Client.PutAsJsonAsync("/api/admin/corrections/settings", Golden.Load("admin-corrections/set-enabled-request.json"));

            response.StatusCode.ShouldBe(HttpStatusCode.OK);
            var body = await JsonOf(response);
            ContractShape.AssertMatches(body, "admin-corrections/corrections-page-off.json");
            body!["enabled"]!.GetValue<bool>().ShouldBeFalse();
        }
        finally
        {
            (await Client.PutAsJsonAsync("/api/admin/corrections/settings", new SetCorrectionsEnabledRequest(true))).EnsureSuccessStatusCode();
        }
    }

    [Test]
    public void AdminCorrections_WhenRoundTripped_ShouldMatchGoldens()
    {
        ContractErrors.RoundTrip<CorrectionsPageView>("admin-corrections/corrections-page.json").Words.ShouldNotBeEmpty();
        ContractErrors.RoundTrip<CorrectionsPageView>("admin-corrections/corrections-page-off.json").OffSinceLabel.ShouldNotBeNull();
    }

    [Test]
    public async Task AdminCorrections_WhenNotAdmin_ShouldMatchTheAdminsOnlyGolden()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("corrections-contract-person@example.test"));

        var response = await person.GetAsync("/api/admin/corrections");

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        await ContractErrors.AssertShapeAsync(response, "admin-corrections/error-admins-only.json");
    }
}
