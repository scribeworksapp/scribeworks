using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Speakers;

[TestFixture]
public class ViewTests : SpeakerJobsFixture
{
    // Lines of the given lengths in seconds, back to back from 0.
    private async Task<Guid> RecordingAsync(string externalId, int[] seconds, string? phoneName = "Pixel 8", bool withAudio = true)
    {
        var start = 0;
        var segments = new List<SegmentInput>();
        foreach (var (length, i) in seconds.Select((s, i) => (s, i)))
        {
            segments.Add(new SegmentInput(start, start + (length * 1000), $"Line {i}."));
            start += length * 1000;
        }

        var id = await CreateAsync(Client, NewRequest(externalId, phoneName: phoneName) with { Segments = segments, DurationMs = Math.Max(1, start) });
        if (withAudio)
        {
            (await PutAudioAsync(Client, id, new byte[2048])).EnsureSuccessStatusCode();
            await WaitUntilIdleAsync(id);
            await SetStateAsync(id, SpeakersState.None);
        }

        return id;
    }

    private async Task<JsonNode> SpeakersOfAsync(Guid id)
    {
        var response = await Client.GetAsync($"/api/recordings/{id}");
        response.EnsureSuccessStatusCode();
        return (await JsonOf(response))!;
    }

    private static JsonArray Rows(JsonNode body) => body["speakers"]!["rows"]!.AsArray();

    [Test]
    public async Task Get_WhenSeeded_ShouldMatchTheGoldenShape()
    {
        var id = await RecordingAsync("view-golden", [5, 12, 8, 30, 9, 40]);
        await SeedSpeakersAsync(id, (1, "Joel", [0, 3]), (2, null, [1, 4]), (3, "Lena Fischer", [2, 5]));

        var body = await SpeakersOfAsync(id);

        var speakers = body["speakers"]!;
        ContractShape.AssertMatches(body, "speakers/recording-page-speakers.json");
        speakers["state"]!.GetValue<string>().ShouldBe("done");
        speakers["foundLabel"]!.GetValue<string>().ShouldBe("2 Jan 2026, 10:04 · on server");
        speakers["statusLabel"].ShouldBeNull();
    }

    [Test]
    public async Task Get_WhenTheSpeakersCameFromThePhone_ShouldSaySourcePhone()
    {
        var id = await RecordingAsync("view-source", [5, 12]);
        await SeedSpeakersAsync(id, (1, null, [0]), (2, null, [1]));
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.Recordings.SingleAsync(r => r.Id == id)).SpeakersSource = SpeakersSource.Phone;
            await db.SaveChangesAsync();
        }

        var body = await SpeakersOfAsync(id);

        body["speakers"]!["source"]!.GetValue<string>().ShouldBe("phone");
    }

    [Test]
    public async Task Get_WhenNothingWroteSpeakers_ShouldHaveNoSource()
    {
        var id = await RecordingAsync("view-no-source", [5, 12], withAudio: false);

        var body = await SpeakersOfAsync(id);

        body["speakers"]!["source"].ShouldBeNull();
    }

    [Test]
    public async Task Get_WhenSeeded_ShouldShowRowsMostTalkTimeFirstWithShareSummingTo100()
    {
        var id = await RecordingAsync("view-order", [5, 12, 8, 30, 9, 40]);
        await SeedSpeakersAsync(id, (1, "Joel", [0, 1]), (2, null, [2, 4]), (3, "Lena Fischer", [3, 5]));

        var rows = Rows(await SpeakersOfAsync(id));

        rows.Select(r => r!["number"]!.GetValue<int>()).ShouldBe([3, 1, 2]);
        rows.Select(r => r!["talkLabel"]!.GetValue<string>()).ShouldBe(["1:10", "0:17", "0:17"]);
        rows.Sum(r => r!["sharePct"]!.GetValue<int>()).ShouldBe(100);
        rows.Select(r => r!["lines"]!.GetValue<int>()).ShouldBe([2, 2, 2]);
    }

    [Test]
    public async Task Get_WhenSpeakerUnnamed_ShouldLabelSpeakerNAndUseTheNumberAsInitials()
    {
        var id = await RecordingAsync("view-names", [30, 30, 30]);
        await SeedSpeakersAsync(id, (4, null, [0]), (1, "Mara Okafor", [1]), (2, "Joel", [2]));

        var rows = Rows(await SpeakersOfAsync(id)).ToDictionary(r => r!["number"]!.GetValue<int>());

        rows[4]!["label"]!.GetValue<string>().ShouldBe("Speaker 4");
        rows[4]!["initials"]!.GetValue<string>().ShouldBe("4");
        rows[4]!["name"].ShouldBeNull();
        rows[1]!["label"]!.GetValue<string>().ShouldBe("Mara Okafor");
        rows[1]!["initials"]!.GetValue<string>().ShouldBe("MO");
        rows[2]!["initials"]!.GetValue<string>().ShouldBe("J");
    }

    [Test]
    public async Task Get_WhenMoreThanSixSpeakers_ShouldGiveTintZeroAboveSix()
    {
        var id = await RecordingAsync("view-tints", Enumerable.Repeat(30, 8).ToArray());
        await SeedSpeakersAsync(id, Enumerable.Range(1, 8).Select(n => (n, (string?)null, new[] { n - 1 })).ToArray());

        var rows = Rows(await SpeakersOfAsync(id));

        rows.ToDictionary(r => r!["number"]!.GetValue<int>(), r => r!["tint"]!.GetValue<int>())
            .ShouldBe(new Dictionary<int, int> { [1] = 1, [2] = 2, [3] = 3, [4] = 4, [5] = 5, [6] = 6, [7] = 0, [8] = 0 });
    }

    [Test]
    public async Task Get_WhenSpeakersTalkUnder20Seconds_ShouldFlagThemAndNameThemInShortLabel()
    {
        var id = await RecordingAsync("view-short", [60, 60, 19, 5]);
        await SeedSpeakersAsync(id, (1, null, [0]), (2, null, [1]), (3, null, [2]), (4, null, [3]));

        var body = await SpeakersOfAsync(id);

        Rows(body).ToDictionary(r => r!["number"]!.GetValue<int>(), r => r!["isShort"]!.GetValue<bool>())
            .ShouldBe(new Dictionary<int, bool> { [1] = false, [2] = false, [3] = true, [4] = true });
        body["speakers"]!["shortLabel"]!.GetValue<string>()
            .ShouldBe("Speakers 3 and 4 talk for under 20 s each. Is one of them someone else?");
    }

    [Test]
    public async Task Get_WhenNoOneIsShort_ShouldLeaveShortLabelNull()
    {
        var id = await RecordingAsync("view-not-short", [60, 60]);
        await SeedSpeakersAsync(id, (1, null, [0]), (2, null, [1]));

        (await SpeakersOfAsync(id))["speakers"]!["shortLabel"].ShouldBeNull();
    }

    [Test]
    public async Task Get_WhenMergedRemovedOrHandMoved_ShouldShowTheEffectiveSpeakerOnEachSegment()
    {
        var id = await RecordingAsync("view-effective", [30, 30, 30, 30, 30]);
        await SeedSpeakersAsync(id, (1, "Joel", [0]), (2, "Lena", [1, 2]), (3, "Mara", [3]), (4, null, [4]));
        await SetMergedAsync(id, 2, 1);
        await SetRemovedAsync(id, 4);
        await SetHandSpeakerAsync(id, 3, 1);
        var stored = await ReadSpeakersAsync(id);
        var byNumber = stored.Speakers.ToDictionary(s => s.Number, s => s.Id);

        var body = await SpeakersOfAsync(id);

        Rows(body).Select(r => r!["number"]!.GetValue<int>()).ShouldBe([1, 3]);
        var onSegments = body["segments"]!.AsArray().Select(s => s!["speakerId"]?.GetValue<Guid>()).ToList();
        onSegments.ShouldBe([byNumber[1], byNumber[1], byNumber[1], byNumber[1], null]);
        Rows(body).First(r => r!["number"]!.GetValue<int>() == 1)!["lines"]!.GetValue<int>().ShouldBe(4);
        body["speakers"]!["timeline"]!.AsArray().Count.ShouldBe(1);
    }

    [Test]
    public async Task Get_WhenNameEqualsMine_ShouldSetIsYou()
    {
        var id = await RecordingAsync("view-is-you", [30, 30]);
        await SeedSpeakersAsync(id, (1, "admin", [0]), (2, "Lena", [1]));

        var rows = Rows(await SpeakersOfAsync(id)).ToDictionary(r => r!["number"]!.GetValue<int>(), r => r!["isYou"]!.GetValue<bool>());

        rows.ShouldBe(new Dictionary<int, bool> { [1] = true, [2] = false });
    }

    [Test]
    public async Task Get_WhenQueued_ShouldGiveTheQueuedLabelAndStillShowStoredRows()
    {
        var id = await RecordingAsync("view-queued", [30, 30]);
        await SeedSpeakersAsync(id, (1, "Joel", [0]), (2, "Lena", [1]));
        await SetStateAsync(id, SpeakersState.Queued, 0);

        var body = await SpeakersOfAsync(id);

        var speakers = body["speakers"]!;
        speakers["state"]!.GetValue<string>().ShouldBe("queued");
        speakers["statusLabel"]!.GetValue<string>().ShouldBe("Waiting for its turn. Names appear when it's done.");
        speakers["foundLabel"].ShouldBeNull();
        Rows(body).Count.ShouldBe(2);
        body["segments"]![0]!["speakerId"].ShouldNotBeNull();
    }

    [Test]
    public async Task Get_WhenRunning_ShouldEstimateFromTheLengthInWholeMinutes()
    {
        var id = await RecordingAsync("view-running", [32 * 60]);
        await SetStateAsync(id, SpeakersState.Running, 40);

        var speakers = (await SpeakersOfAsync(id))["speakers"]!;

        speakers["state"]!.GetValue<string>().ShouldBe("running");
        speakers["progressPct"]!.GetValue<int>().ShouldBe(40);
        speakers["statusLabel"]!.GetValue<string>().ShouldBe("About 2 min for a 32 min recording. Names appear when it's done.");
        ContractShape.AssertMatches(await SpeakersOfAsync(id), "speakers/recording-page-identifying.json");
    }

    [Test]
    public async Task Get_WhenFailed_ShouldGiveTheErrorLabelAndStillShowStoredRows()
    {
        var id = await RecordingAsync("view-failed", [30, 30]);
        await SeedSpeakersAsync(id, (1, "Joel", [0]), (2, "Lena", [1]));
        await SetStateAsync(id, SpeakersState.Failed, 0, "The server ran out of memory on this 3 h 10 min recording.");

        var body = await SpeakersOfAsync(id);

        var speakers = body["speakers"]!;
        speakers["state"]!.GetValue<string>().ShouldBe("failed");
        speakers["errorLabel"]!.GetValue<string>().ShouldBe("The server ran out of memory on this 3 h 10 min recording.");
        speakers["progressPct"].ShouldBeNull();
        Rows(body).Count.ShouldBe(2);
        ContractShape.AssertMatches(body, "speakers/recording-page-failed.json");
    }

    [Test]
    public async Task Get_WhenNoAudioOnTheServer_ShouldSayNeedsAudioAndStillGiveNoRows()
    {
        var id = await RecordingAsync("view-needs-audio", [30], phoneName: "Pixel 8", withAudio: false);

        var speakers = (await SpeakersOfAsync(id))["speakers"]!;

        speakers["state"]!.GetValue<string>().ShouldBe("needs_audio");
        speakers["statusLabel"]!.GetValue<string>().ShouldBe("This recording's audio stayed on Pixel 8. Open it on the phone and choose \"Upload audio for this one\".");
        speakers["errorLabel"].ShouldBeNull();
        Rows(await SpeakersOfAsync(id)).ShouldBeEmpty();
    }

    [Test]
    public async Task Get_WhenAudioIsThereAndNothingWasQueued_ShouldSayNoneWithNoLabels()
    {
        var id = await RecordingAsync("view-none", [30]);

        var speakers = (await SpeakersOfAsync(id))["speakers"]!;

        speakers["state"]!.GetValue<string>().ShouldBe("none");
        speakers["statusLabel"].ShouldBeNull();
        speakers["errorLabel"].ShouldBeNull();
        speakers["rows"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task Get_WhenFixesExist_ShouldSayHowMany()
    {
        var id = await RecordingAsync("view-fixes", [30, 30, 30, 30]);
        await SeedSpeakersAsync(id, (1, "Joel", [0]), (2, "Lena", [1]), (3, null, [2, 3]));
        await SetHandSpeakerAsync(id, 2, 1);
        await SetHandSpeakerAsync(id, 3, 2);

        var speakers = (await SpeakersOfAsync(id))["speakers"]!;

        speakers["fixesLabel"]!.GetValue<string>().ShouldBe("You named 2 speakers and moved 2 lines by hand.");
    }

    [Test]
    public async Task Get_WhenNothingWasFixed_ShouldLeaveFixesLabelNull()
    {
        var id = await RecordingAsync("view-no-fixes", [30, 30]);
        await SeedSpeakersAsync(id, (1, null, [0]), (2, null, [1]));

        (await SpeakersOfAsync(id))["speakers"]!["fixesLabel"].ShouldBeNull();
    }

    [Test]
    public async Task Get_WhenSpeakerTalksInLongAndShortLines_ShouldSampleOnlyThreeToFifteenSecondLinesSpreadAcross()
    {
        // Lines: 2 s (too short), then 3 s, 15 s, 16 s (too long), 4, 5, 6, 7 s clips.
        var id = await RecordingAsync("view-samples", [2, 3, 15, 16, 4, 5, 6, 7]);
        await SeedSpeakersAsync(id, (1, null, [0, 1, 2, 3, 4, 5, 6, 7]));

        var row = Rows(await SpeakersOfAsync(id))[0]!;

        var samples = row["samples"]!.AsArray();
        samples.Count.ShouldBe(3);
        samples.Select(s => s!["text"]!.GetValue<string>()).ShouldBe(["Line 1.", "Line 4.", "Line 7."]);
        samples.Select(s => s!["endMs"]!.GetValue<int>() - s["startMs"]!.GetValue<int>()).ShouldAllBe(ms => ms >= 3000 && ms <= 15000);
    }

    [Test]
    public async Task Get_WhenConsecutiveLinesShareASpeaker_ShouldJoinThemInTheTimeline()
    {
        var id = await RecordingAsync("view-timeline", [10, 10, 10, 10, 10]);
        await SeedSpeakersAsync(id, (1, "Joel", [0, 1, 4]), (2, "Lena", [2, 3]));
        var byNumber = (await ReadSpeakersAsync(id)).Speakers.ToDictionary(s => s.Number, s => s.Id);

        var timeline = (await SpeakersOfAsync(id))["speakers"]!["timeline"]!.AsArray();

        timeline.Select(b => (b!["speakerId"]!.GetValue<Guid>(), b["startMs"]!.GetValue<int>(), b["endMs"]!.GetValue<int>()))
            .ShouldBe([(byNumber[1], 0, 20000), (byNumber[2], 20000, 40000), (byNumber[1], 40000, 50000)]);
    }

    [Test]
    public async Task Get_WhenBlocksStartLate_ShouldLabelEachBlockWithItsStartTime()
    {
        var id = await RecordingAsync("view-timeline-label", [10, 10, 10, 10, 10]);
        await SeedSpeakersAsync(id, (1, "Joel", [0, 1, 4]), (2, "Lena", [2, 3]));

        var timeline = (await SpeakersOfAsync(id))["speakers"]!["timeline"]!.AsArray();

        timeline.Select(b => b!["startLabel"]!.GetValue<string>()).ShouldBe(["00:00:00", "00:00:20", "00:00:40"]);
    }

    [Test]
    public async Task Get_WhenOneSpeaker_ShouldMatchTheOneSpeakerShape()
    {
        var id = await RecordingAsync("view-one", [30, 30]);
        await SeedSpeakersAsync(id, (1, "Joel", [0, 1]));

        var body = await SpeakersOfAsync(id);

        ContractShape.AssertMatches(body, "speakers/recording-page-one-speaker.json");
        Rows(body).Single()!["sharePct"]!.GetValue<int>().ShouldBe(100);
    }

    [Test]
    public async Task Get_WhenAnotherPersonReadsIt_ShouldNotFindTheRecording()
    {
        var id = await RecordingAsync("view-other", [30]);
        using var other = ClientFor(await TestUsers.ApprovedAsync("view-other@example.test"));

        var response = await other.GetAsync($"/api/recordings/{id}");

        response.StatusCode.ShouldBe(System.Net.HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Get_WhenAFakeDiarizerRunIsDone_ShouldGiveTheEngineAndFoundLabels()
    {
        var id = await CreateSettledAsync("view-engine-done");

        var speakers = await SpeakersViewOfAsync(id);

        speakers["state"]!.GetValue<string>().ShouldBe("done");
        speakers["engineLabel"]!.GetValue<string>().ShouldBe("fake-diarizer");
        speakers["foundLabel"]!.GetValue<string>().ShouldBe("2 Jan 2026, 10:04 · on server");
    }

    [TestCase(SpeakersState.Queued)]
    [TestCase(SpeakersState.Running)]
    [TestCase(SpeakersState.Failed)]
    public async Task Get_WhenTheStateIsNotDone_ShouldLeaveEngineAndFoundLabelsNull(SpeakersState state)
    {
        var id = await CreateSettledAsync($"view-engine-{state}");
        await SetStateAsync(id, state, 10, state == SpeakersState.Failed ? "It broke." : null);

        var speakers = await SpeakersViewOfAsync(id);

        (await ReadSpeakersAsync(id)).Engine.ShouldBe("fake-diarizer");
        speakers["engineLabel"].ShouldBeNull();
        speakers["foundLabel"].ShouldBeNull();
    }

    [TestCase(null)]
    [TestCase("")]
    public async Task Get_WhenFailedWithoutAnError_ShouldLeaveErrorLabelNull(string? error)
    {
        var id = await RecordingAsync($"view-failed-empty-{error}", [30]);
        await SetStateAsync(id, SpeakersState.Failed, 0, error);

        (await SpeakersOfAsync(id))["speakers"]!["errorLabel"].ShouldBeNull();
    }

    [Test]
    public async Task Get_WhenNameMatchesMineWithOtherCaseAndSpaces_ShouldSetIsYou()
    {
        var id = await RecordingAsync("view-is-you-loose", [30, 30]);
        await SeedSpeakersAsync(id, (1, "  ADMIN ", [0]), (2, "administrator", [1]));

        var rows = Rows(await SpeakersOfAsync(id)).ToDictionary(r => r!["number"]!.GetValue<int>(), r => r!["isYou"]!.GetValue<bool>());

        rows.ShouldBe(new Dictionary<int, bool> { [1] = true, [2] = false });
    }

    [Test]
    public async Task Get_WhenOneSpeakerIsShort_ShouldNameThemInTheSingularShortLabel()
    {
        var id = await RecordingAsync("view-short-one", [60, 5]);
        await SeedSpeakersAsync(id, (1, null, [0]), (2, null, [1]));

        (await SpeakersOfAsync(id))["speakers"]!["shortLabel"]!.GetValue<string>().ShouldBe("Speaker 2 talks for under 20 s. Is it someone else?");
    }

    [Test]
    public async Task Get_WhenThreeUnnamedSpeakersAreShort_ShouldListTheirNumbers()
    {
        var id = await RecordingAsync("view-short-three", [60, 5, 6, 7]);
        await SeedSpeakersAsync(id, (1, null, [0]), (2, null, [1]), (3, null, [2]), (4, null, [3]));

        (await SpeakersOfAsync(id))["speakers"]!["shortLabel"]!.GetValue<string>()
            .ShouldBe("Speakers 2, 3 and 4 talk for under 20 s each. Is one of them someone else?");
    }

    [Test]
    public async Task Get_WhenAShortSpeakerIsNamed_ShouldUseFullLabels()
    {
        var id = await RecordingAsync("view-short-named", [60, 5, 6]);
        await SeedSpeakersAsync(id, (1, null, [0]), (2, "Lena", [1]), (3, null, [2]));

        (await SpeakersOfAsync(id))["speakers"]!["shortLabel"]!.GetValue<string>()
            .ShouldBe("Lena and Speaker 3 talk for under 20 s each. Is one of them someone else?");
    }
}
