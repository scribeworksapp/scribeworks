using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Cleanup.Contracts;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;

namespace ScribeWorks.WebApi.Tests.Cleanup.Api;

// What the real clean-up views and service do with stored rows. One host; each test makes its own person and recording.
[TestFixture]
public class CleanupApiTests : CleanupFixture
{
    private const string RAW = "um we deploy it with cube control on halyard";

    [Test]
    public async Task GetRecording_WhenNewHeardAsAppearsInRawText_ShouldShowVocabularyChangedBanner()
    {
        var (client, id, owner) = await ArrangeAsync(RAW);
        await SeedReadyAsync(id, startedAgo: TimeSpan.FromHours(1));
        await Seed.TermAsync(owner, "kubectl", ["cube control"]);

        var banner = (await ViewOf(client, id))["banner"]!;

        banner["kind"]!.GetValue<string>().ShouldBe("vocabularyChanged");
        banner["text"]!.GetValue<string>().ShouldBe("kubectl: the raw text has \"cube control\" once.");
        banner["action"]!["kind"]!.GetValue<string>().ShouldBe("cleanUpAgain");
    }

    [Test]
    public async Task GetRecording_WhenVocabularyChangedButNotInThisRecording_ShouldShowNoBanner()
    {
        var (client, id, owner) = await ArrangeAsync(RAW);
        // The run started after both forms were added: one is not in this recording, the other was already known.
        await Seed.TermAsync(owner, "Priya", ["pre ya"]);
        await Seed.TermAsync(owner, "kubectl", ["cube control"]);
        await SeedReadyAsync(id, startedAgo: TimeSpan.FromHours(-1));

        var view = await ViewOf(client, id);

        view["banner"].ShouldBeNull();
        view["state"]!.GetValue<string>().ShouldBe("ready");
    }

    [Test]
    public async Task GetChanges_ShouldMarkRemovedAddedAndVocabTokens()
    {
        var (client, id, _) = await ArrangeAsync(RAW);
        await SeedReadyAsync(id, text: "We really deploy it with kubectl on Halyard.");

        var changes = await (await client.GetAsync($"/api/recordings/{id}/cleanup/changes")).Content.ReadFromJsonAsync<ChangesView>();

        var tokens = changes!.Segments.Single().Tokens;
        tokens.ShouldContain(t => t.Text == "um" && t.Kind == "removed");
        tokens.ShouldContain(t => t.Text == "really" && t.Kind == "added");
        tokens.ShouldContain(t => t.Text == "kubectl" && t.Kind == "vocab" && t.HeardAs == "cube control");
        tokens.ShouldContain(t => t.Text == "deploy" && t.Kind == "same");
        changes.Segments.Single().TimeLabel.ShouldBe("00:00");
        changes.Legend.Select(l => l.Kind).ShouldBe(["same", "removed", "added", "vocab"]);
    }

    [Test]
    public async Task GetChanges_WhenTheSegmentWasKeptRaw_ShouldShowEveryWordUnchanged()
    {
        var (client, id, _) = await ArrangeAsync(RAW);
        await SeedReadyAsync(id, text: RAW, keptRaw: true);

        var changes = await (await client.GetAsync($"/api/recordings/{id}/cleanup/changes")).Content.ReadFromJsonAsync<ChangesView>();

        changes!.Segments.Single().Tokens.ShouldAllBe(t => t.Kind == "same");
    }

    [Test]
    public async Task GetRecording_WhenFailedAfterAnEarlierSuccess_ShouldShowRawAndTheFailedBanner()
    {
        var (client, id, _) = await ArrangeAsync(RAW);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Failed, row => row.Mode = CleanupMode.Light);
        await Seed.SegmentsAsync(id, new CleanSegment { Index = 0, Text = "We deploy it.", ParagraphStart = true });

        var view = await ViewOf(client, id);

        view["state"]!.GetValue<string>().ShouldBe("failed");
        view["segments"].ShouldBeNull();
        view["openIn"]!.GetValue<string>().ShouldBe("raw");
        view["banner"]!["kind"]!.GetValue<string>().ShouldBe("failed");
        view["banner"]!["text"]!.GetValue<string>().ShouldContain("couldn't be reached");
        view["banner"]!["action"]!["kind"]!.GetValue<string>().ShouldBe("retry");
        (await client.GetAsync($"/api/recordings/{id}/cleanup/changes")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task PostCleanup_WhenPartIndexIsUnknown_ShouldReturnAFieldError()
    {
        var (client, id, _) = await ArrangeAsync(RAW);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Partial, row => row.FailedParts = [new FailedPart(1, 0, 0)]);

        var response = await client.PostAsJsonAsync($"/api/recordings/{id}/cleanup", new CleanupRequest(null, 9));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["field"]!.GetValue<string>().ShouldBe("partIndex");
    }

    [Test]
    public async Task PostCleanup_WhenModeIsPolished_ShouldQueueARequestedJobInPolished()
    {
        var (client, id, owner) = await ArrangeAsync(RAW);

        var response = await client.PostAsJsonAsync($"/api/recordings/{id}/cleanup", new CleanupRequest("polished", null));

        response.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        var row = await Seed.ReadAsync(id);
        row!.RequestedMode.ShouldBe(CleanupMode.Polished);
        row.Reason.ShouldBe(CleanTranscriptReason.Requested);
        row.RequestedByUserId.ShouldBe(owner);
        (await response.Content.ReadFromJsonAsync<CleanupView>())!.State.ShouldBe("queued");
    }

    [Test]
    public async Task GetRecording_WhenPartial_ShouldListTheFailedRangeAsTimes()
    {
        var (client, id, _) = await ArrangeAsync(RAW);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Partial, row => row.FailedParts = [new FailedPart(1, 0, 0)]);
        await Seed.SegmentsAsync(id, new CleanSegment { Index = 0, Text = "We deploy it.", ParagraphStart = true });

        var view = await ViewOf(client, id);

        view["state"]!.GetValue<string>().ShouldBe("partial");
        view["failedParts"]![0]!["fromLabel"]!.GetValue<string>().ShouldBe("00:00");
        view["failedParts"]![0]!["toLabel"]!.GetValue<string>().ShouldBe("00:04");
        view["banner"]!["kind"]!.GetValue<string>().ShouldBe("partFailed");
        view["banner"]!["text"]!.GetValue<string>().ShouldBe("00:00–00:04 failed and shows raw.");
        view["banner"]!["action"]!["partIndex"]!.GetValue<int>().ShouldBe(1);
        view["pillLabel"]!.GetValue<string>().ShouldBe("Cleaned 2 of 3 parts");
    }

    [Test]
    public async Task GetRecording_WhenRunning_ShouldShowProgressAndRaw()
    {
        var (client, id, _) = await ArrangeAsync(RAW);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Running);

        var view = await ViewOf(client, id);

        view["progress"]!["percent"]!.GetValue<int>().ShouldBe(33);
        view["progress"]!["label"]!.GetValue<string>().ShouldBe("part 2 of 3");
        view["pillLabel"]!.GetValue<string>().ShouldBe("Cleaning up 33%");
        view["segments"].ShouldBeNull();
    }

    [Test]
    public async Task GetRecording_WhenReady_ShouldBuildTheCardFromTheStoredFigures()
    {
        var (client, id, owner) = await ArrangeAsync(RAW);
        await SeedReadyAsync(id, text: "We deploy it.");
        var term = await Seed.TermAsync(owner, "kubectl", ["cube control"]);
        await Seed.ApplicationAsync(term, id, 2);

        var view = await ViewOf(client, id);

        view["card"]!["modeLabel"]!.GetValue<string>().ShouldBe("Light");
        view["card"]!["modelLabel"]!.GetValue<string>().ShouldBe("test-model");
        view["card"]!["changesLabel"]!.GetValue<string>().ShouldBe("12 words removed · 4 rewrites");
        view["card"]!["vocabularyLabel"]!.GetValue<string>().ShouldBe("2 fixes, 1 word: kubectl");
        view["card"]!["keptRawLabel"]!.GetValue<string>().ShouldBe("none");
    }

    [Test]
    public async Task GetTranscript_WhenVersionIsCleanAndFormatIsSrt_ShouldUseRawSegmentTimes()
    {
        var (client, id, _) = await ArrangeAsync(RAW);
        await SeedReadyAsync(id, text: "We deploy it with kubectl.");

        var srt = await (await client.GetAsync($"/api/recordings/{id}/transcript?format=srt&version=clean")).Content.ReadAsStringAsync();

        srt.ShouldBe("1\n00:00:00,000 --> 00:00:04,200\nWe deploy it with kubectl.\n\n");
    }

    [Test]
    public async Task GetTranscript_WhenVersionIsCleanAndFormatIsTxt_ShouldWriteParagraphs()
    {
        var (client, id, _) = await ArrangeAsync(RAW);
        await SeedReadyAsync(id, text: "We deploy it with kubectl.");

        var txt = await (await client.GetAsync($"/api/recordings/{id}/transcript?format=txt&version=clean")).Content.ReadAsStringAsync();

        txt.ShouldBe("We deploy it with kubectl.\n");
    }

    private async Task<(HttpClient Client, Guid Id, Guid Owner)> ArrangeAsync(string text)
    {
        var email = $"cleanup-api-{Guid.NewGuid():N}@example.test";
        var client = ClientFor(await TestUsers.ApprovedAsync(email));
        // An upload only gets a row when a model is set; upload without one, so each test starts with no row.
        var endpoint = Settings.Setup.Endpoint;
        Settings.Setup = Settings.Setup with { Endpoint = null };
        var id = await UploadAsync(client, text);
        Settings.Setup = Settings.Setup with { Endpoint = endpoint };
        return (client, id, await Seed.UserIdAsync(email));
    }

    private async Task SeedReadyAsync(Guid id, string text = "We deploy it with kubectl.", TimeSpan? startedAgo = null, bool keptRaw = false)
    {
        var heard = text.Contains("kubectl", StringComparison.Ordinal);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Ready, row =>
        {
            row.KeptRawCount = keptRaw ? 1 : 0;
            row.StartedAt = Clock.GetUtcNow() - (startedAgo ?? TimeSpan.Zero);
        });
        var fixes = heard
            ? new[] { new CleanSegmentFix(text.IndexOf("kubectl", StringComparison.Ordinal), text.IndexOf("kubectl", StringComparison.Ordinal) + 7, Guid.NewGuid(), "cube control", "kubectl", "mine") }
            : [];
        await Seed.SegmentsAsync(id, new CleanSegment { Index = 0, Text = text, ParagraphStart = true, KeptRaw = keptRaw, Fixes = fixes });
    }

    private static async Task<JsonNode> ViewOf(HttpClient client, Guid id)
        => (await (await client.GetAsync($"/api/recordings/{id}")).Content.ReadFromJsonAsync<JsonNode>())!["cleanup"]!;
}
