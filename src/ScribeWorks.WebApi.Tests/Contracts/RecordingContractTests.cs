using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Cleanup.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Summaries.Contracts;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Contracts;

[TestFixture]
public class RecordingContractTests : RecordingsFixture
{
    [Test]
    public void CreateRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        var actual = RoundTrip<CreateRecordingRequest>("recordings/create-request.json");

        actual!["transcription"]!["modelFileVersion"]!.GetValue<string>().ShouldBe("small.en-q5_1@2026-03");
        actual["transcription"]!["vocabularyHints"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public void CreateRequestLanguages_WhenRoundTripped_ShouldMatchGolden()
    {
        var actual = RoundTrip<CreateRecordingRequest>("recordings/create-request-languages.json");

        actual!["languages"]!.AsArray().Count.ShouldBe(2);
        actual["segments"]![0]!["language"]!.GetValue<string>().ShouldBe("th");
    }

    [Test]
    public void ReplaceTranscriptRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        var actual = RoundTrip<ReplaceTranscriptRequest>("recordings/replace-transcript-request.json");

        actual!["languages"]!.AsArray().Count.ShouldBe(2);
        actual["speakers"].ShouldNotBeNull();
        actual["transcription"]!["transcribingMs"]!.GetValue<long>().ShouldBe(412_000);
    }

    [Test]
    public void CreateResponse_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<CreateRecordingResponse>("recordings/create-response.json").ShouldNotBeNull();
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
    public void RecordingPage_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<RecordingPageView>("recordings/recording-page.json").ShouldNotBeNull();
    }

    [Test]
    public void RecordingPageLanguages_WhenRoundTripped_ShouldMatchGolden()
    {
        var actual = RoundTrip<RecordingPageView>("recordings/recording-page-languages.json");

        actual!["languages"]!["mixed"]!.GetValue<bool>().ShouldBeTrue();
        actual["languages"]!["mainLabel"]!.GetValue<string>().ShouldBe("English");
        actual["segments"]![0]!["languageTag"].ShouldBeNull();
        actual["segments"]![3]!["languageTag"]!.GetValue<string>().ShouldBe("TH");
    }

    [Test]
    public async Task RecordingsPage_WhenOwnersListsEverything_ShouldMatchGolden()
    {
        using var owner = ClientFor(await TestUsers.ApprovedAsync("contract-list-owner@example.test"));
        await CreateAsync(owner, NewRequest("contract-list"));

        var response = await owner.GetAsync("/api/recordings?owner=all");

        response.EnsureSuccessStatusCode();
        var body = await JsonOf(response);
        ContractShape.AssertMatches(body, "recordings/recordings-page.json");
        body.ShouldNotBeNull();
    }

    [Test]
    public async Task RecordingsPageEmpty_WhenNothingAtAll_ShouldMatchGolden()
    {
        using var newcomer = ClientFor(await TestUsers.ApprovedAsync("contract-list-empty@example.test"));

        var response = await newcomer.GetAsync("/api/recordings");

        var body = await JsonOf(response);
        ContractShape.AssertMatches(body, "recordings/recordings-page-empty.json");
        body.ShouldNotBeNull();
    }

    [Test]
    public async Task RecordingPage_WhenOwnerReads_ShouldMatchGolden()
    {
        using var owner = ClientFor(await TestUsers.ApprovedAsync("contract-page-owner@example.test"));
        var id = await CreateAsync(owner, NewRequest("contract-page"));
        (await PutAudioAsync(owner, id, [1, 2, 3])).EnsureSuccessStatusCode();

        var response = await owner.GetAsync($"/api/recordings/{id}");

        var body = await JsonOf(response);
        ContractShape.AssertMatches(body, "recordings/recording-page.json");
        body.ShouldNotBeNull();
        body.AsObject().ContainsKey("languages").ShouldBeTrue();
        body["languages"].ShouldBeNull();
        body["segments"]!.AsArray().ShouldAllBe(s => s!.AsObject().ContainsKey("languageTag") && s["languageTag"] == null);
    }

    [Test]
    public void RecordingPageViewer_WhenBuiltByHand_ShouldMatchGolden()
    {
        // No viewer can read yet, so the viewer's page is built by hand here and checked for real once viewers exist.
        var viewer = new RecordingPageView(
            Guid.NewGuid(), "Plaud · 5 Dec 07:15", "plaud", "Plaud", "5 Dec 2026, 07:15", null, "5 Dec 2026, 08:12", "5 Dec 2026, 08:29", "1:02:03", 3723000, 9120, null, false, "whisper-small", "en", null,
            "/api/recordings/x/audio", "m4a · 27.1 MB", [new SegmentView(0, 0, 4200, "00:00:00", "Okay.", null, null)],
            new SpeakersView("none", null, null, null, null, null, null, null, [], []),
            "viewer", "Mia Chen", null, "Shared 4 Dec", false, null,
            Golden.Load("summaries/summary-card-ready.json").Deserialize<SummaryCardView>(JsonSerializerOptions.Web)! with { Details = null, CanSetUp = false, PollAfterMs = null, SuggestedTitle = null, Tags = null },
            Golden.Load("cleanup/cleanup-page.json").Deserialize<CleanupView>(JsonSerializerOptions.Web)!,
            false,
            null,
            TranscriptionStatusView.None);

        RoundTrip<RecordingPageView>("recordings/recording-page-viewer.json").ShouldNotBeNull();
        var actual = JsonSerializer.SerializeToNode(viewer, JsonSerializerOptions.Web);
        ContractShape.AssertMatches(actual, "recordings/recording-page-viewer.json");
        actual.ShouldNotBeNull();
    }

    [Test]
    public void Sharing_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<SharingView>("sharing/sharing.json").ShouldNotBeNull();
    }

    [Test]
    public async Task Sharing_WhenOwnerSharesWithSomeone_ShouldMatchGolden()
    {
        using var owner = ClientFor(await TestUsers.ApprovedAsync("contract-share-owner@example.test"));
        using var friend = ClientFor(await TestUsers.ApprovedAsync("contract-share-friend@example.test"));
        var id = await CreateAsync(owner, NewRequest("contract-share"));
        var friendId = await UserIdOfAsync(owner, "contract-share-friend@example.test");
        (await ShareAsync(owner, id, friendId)).EnsureSuccessStatusCode();

        var response = await owner.GetAsync($"/api/recordings/{id}/sharing");

        var body = await JsonOf(response);
        ContractShape.AssertMatches(body, "sharing/sharing.json");
        var people = body!["people"]!.AsArray();
        people.Count.ShouldBe(1);
        people[0]!["userId"]!.GetValue<Guid>().ShouldBe(friendId);
    }

    [Test]
    public void PeopleSearch_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<PeopleSearchView>("sharing/people-search.json").ShouldNotBeNull();
    }

    [Test]
    public async Task PeopleSearch_WhenSearchingByEmail_ShouldMatchGolden()
    {
        using var searcher = ClientFor(await TestUsers.ApprovedAsync("contract-search@example.test"));
        await TestUsers.ApprovedAsync("contract-found@example.test");

        // The caller's own name matches too, and must not be listed.
        var response = await searcher.GetAsync("/api/people?q=contract-");

        var body = await JsonOf(response);
        ContractShape.AssertMatches(body, "sharing/people-search.json");
        var emails = body!["people"]!.AsArray().Select(p => p!["email"]!.GetValue<string>()).ToList();
        emails.ShouldContain("contract-found@example.test");
        emails.ShouldNotContain("contract-search@example.test");
    }

    [Test]
    public void Rename_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<RenameRecordingRequest>("recordings/rename-request.json").ShouldNotBeNull();
    }

    [Test]
    public void Storage_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<StorageView>("recordings/storage.json").ShouldNotBeNull();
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
