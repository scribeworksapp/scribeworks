using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Speakers.Contracts;

public class SpeakersShapeTests
{
    [TestCase("speakers/recording-page-speakers.json")]
    [TestCase("speakers/recording-page-speakers-matched.json")]
    [TestCase("speakers/recording-page-speakers-phone.json")]
    [TestCase("speakers/recording-page-speakers-shared-owner.json")]
    [TestCase("speakers/recording-page-speakers-shared-viewer.json")]
    [TestCase("speakers/recording-page-speakers-shared-named.json")]
    [TestCase("speakers/recording-page-identifying.json")]
    [TestCase("speakers/recording-page-failed.json")]
    [TestCase("speakers/recording-page-needs-audio.json")]
    [TestCase("speakers/recording-page-one-speaker.json")]
    [TestCase("speakers/recording-page-many-speakers.json")]
    public void RecordingPage_WhenRoundTripped_ShouldMatchGolden(string golden)
    {
        RoundTrip<RecordingPageView>(golden).ShouldNotBeNull();
    }

    [Test]
    public void RenameRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<RenameSpeakerRequest>("speakers/name-request.json").ShouldNotBeNull();
    }

    [Test]
    public void MergeRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<MergeSpeakerRequest>("speakers/merge-request.json").ShouldNotBeNull();
    }

    [Test]
    public void MoveRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<MoveSegmentsRequest>("speakers/move-request.json").ShouldNotBeNull();
    }

    [Test]
    public void SplitRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<SplitSegmentRequest>("speakers/split-request.json").ShouldNotBeNull();
    }

    [Test]
    public void IdentifyRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<IdentifyRequest>("speakers/identify-request.json").ShouldNotBeNull();
    }

    [Test]
    public void SpeakerNames_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<SpeakerNamesView>("speakers/speaker-names.json").ShouldNotBeNull();
    }

    [Test]
    public void SpeakersGolden_WhenDone_ShouldHaveFourSpeakersOneUnnamedOneYou()
    {
        var page = Golden.Load("speakers/recording-page-speakers.json").Deserialize<RecordingPageView>(JsonSerializerOptions.Web)!;

        page.Segments.Count.ShouldBeGreaterThanOrEqualTo(12);
        page.Speakers.Rows.Count.ShouldBe(4);
        page.Speakers.Rows.Count(r => r.Name == null).ShouldBe(1);
        page.Speakers.Rows.Count(r => r.IsYou).ShouldBe(1);
        page.Speakers.Rows.ShouldAllBe(r => r.Samples.Count > 0);
        page.Speakers.Timeline.ShouldNotBeEmpty();
        page.Speakers.Timeline[0].StartLabel.ShouldBe("00:13:48");
    }

    [Test]
    public void ManySpeakersGolden_ShouldHaveNineSpeakersTwoShortAndAShortLabel()
    {
        var view = Golden.Load("speakers/recording-page-many-speakers.json").Deserialize<RecordingPageView>(JsonSerializerOptions.Web)!.Speakers;

        view.Rows.Count.ShouldBe(9);
        view.Rows.Count(r => r.IsShort).ShouldBe(2);
        view.ShortLabel.ShouldNotBeNull();
    }

    [Test]
    public void PhoneGolden_ShouldCarryEveryLabelAsANonEmptyString()
    {
        var view = Speakers("speakers/recording-page-speakers-phone.json");

        view.Source.ShouldBe("phone");
        view.SourceTag.ShouldNotBeNullOrWhiteSpace();
        view.FooterLabel.ShouldNotBeNullOrWhiteSpace();
        view.PeopleLabel.ShouldNotBeNullOrWhiteSpace();
        view.PeopleCount.ShouldBe(4);
    }

    [Test]
    public void FailedAndIdentifyingGoldens_ShouldCarryTheirLabels()
    {
        Speakers("speakers/recording-page-failed.json").ErrorLabel.ShouldNotBeNull();
        var identifying = Speakers("speakers/recording-page-identifying.json");
        identifying.ProgressPct.ShouldNotBeNull();
        identifying.StatusLabel.ShouldNotBeNull();
    }

    private static SpeakersView Speakers(string golden) => Golden.Load(golden).Deserialize<RecordingPageView>(JsonSerializerOptions.Web)!.Speakers;

    private static JsonNode? RoundTrip<T>(string goldenPath)
        where T : class
    {
        var record = Golden.Load(goldenPath).Deserialize<T>(JsonSerializerOptions.Web);
        record.ShouldNotBeNull();
        var actual = JsonSerializer.SerializeToNode(record, JsonSerializerOptions.Web);
        ContractShape.AssertMatches(actual, goldenPath);
        return actual;
    }

    private static RecordingPageView Page(string golden) => Golden.Load(golden).Deserialize<RecordingPageView>(JsonSerializerOptions.Web)!;

    [Test]
    public void SharedGoldens_ShouldHoldTheFieldsEachPersonSees()
    {
        var owner = Page("speakers/recording-page-speakers-shared-owner.json");
        var viewer = Page("speakers/recording-page-speakers-shared-viewer.json");
        var named = Page("speakers/recording-page-speakers-shared-named.json");

        foreach (var page in new[] { owner, viewer, named })
        {
            page.OwnerName.ShouldBe("Sam Lee");
            page.Speakers.Rows.Single(r => r.Name == "Lena Fischer").MatchTip.ShouldBe("Recognised from Lena's voice profile");
            page.Speakers.MatchNote.ShouldNotBeNull();
        }

        owner.Access.ShouldBe("owner");
        owner.Speakers.Rows.Single(r => r.Number == 1).ShouldSatisfyAllConditions(
            r => r.IsYou.ShouldBeTrue(),
            r => r.MatchTip.ShouldBe("Recognised from your voice profile"),
            r => r.Unmatch.ShouldBe("own"),
            r => r.UnmatchLabel.ShouldBe("Not me"));
        owner.Speakers.Rows.Single(r => r.Name == "Lena Fischer").ShouldSatisfyAllConditions(
            r => r.IsYou.ShouldBeFalse(),
            r => r.Unmatch.ShouldBe("them"),
            r => r.UnmatchLabel.ShouldBe("Not Lena Fischer"));

        foreach (var page in new[] { viewer, named })
        {
            page.ShouldSatisfyAllConditions(
                p => p.Access.ShouldBe("viewer"),
                p => p.SharingLabel.ShouldBeNull(),
                p => p.SharedLabel.ShouldNotBeNull(),
                p => p.CanDownloadAudio.ShouldBeFalse(),
                p => p.Webhooks.ShouldBeNull(),
                p => p.Summary.Tags.ShouldBeNull());
            page.Speakers.Rows.Single(r => r.Number == 1).ShouldSatisfyAllConditions(r => r.IsYou.ShouldBeFalse(), r => r.Unmatch.ShouldBeNull());
        }

        viewer.Speakers.Rows.ShouldAllBe(r => !r.IsYou && r.Unmatch == null);
        named.Speakers.Rows.Single(r => r.Name == "Lena Fischer").ShouldSatisfyAllConditions(
            r => r.IsYou.ShouldBeTrue(),
            r => r.Unmatch.ShouldBe("me"),
            r => r.UnmatchLabel.ShouldBe("Not me"));
    }
}
