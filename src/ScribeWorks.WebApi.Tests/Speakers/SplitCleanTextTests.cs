using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Cleanup.Contracts;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Cleanup;

namespace ScribeWorks.WebApi.Tests.Speakers;

// A split keeps the clean text right for both halves (SCR-1249), and the Clean view lists every raw line.
[TestFixture]
public class SplitCleanTextTests : CleanupFixture
{
    private const string RAW = "um we deploy it with cube control on halyard";
    private const string CLEAN = "We deploy it with kubectl on halyard.";

    protected override bool RunsCleanupWorker => false;

    [Test]
    public async Task Split_WhenALineLostAFillerAndHasAFixInTheSecondHalf_ShouldCutTheCleanTextAndMoveTheFix()
    {
        var (id, termId) = await ArrangeReadyAsync();

        var response = await SplitAsync(id, 0, RAW.IndexOf("with", StringComparison.Ordinal));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var rows = await Seed.ReadSegmentsAsync(id);
        rows.Select(r => r.Index).ShouldBe([0, 1]);
        rows[0].Text.ShouldBe("We deploy it");
        rows[0].Fixes.ShouldBeEmpty();
        rows[0].ParagraphStart.ShouldBeTrue();
        rows[1].Text.ShouldBe("with kubectl on halyard.");
        rows[1].ParagraphStart.ShouldBeFalse();
        var fix = rows[1].Fixes.Single();
        rows[1].Text[fix.Start..fix.End].ShouldBe("kubectl");
        fix.TermId.ShouldBe(termId);
        (await Seed.ReadApplicationCountAsync(id, termId)).ShouldBe(1);
        (await TxtAsync(id)).ShouldBe("We deploy it\n\nSpeaker 1: with kubectl on halyard.\n");
    }

    [Test]
    public async Task Split_WhenTheCutLandsInsideAFix_ShouldMakeBothHalvesRawAndKeptRaw()
    {
        var (id, termId) = await ArrangeReadyAsync();

        var response = await SplitAsync(id, 0, RAW.IndexOf("control", StringComparison.Ordinal));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var rows = await Seed.ReadSegmentsAsync(id);
        rows.Select(r => r.Text).ShouldBe(["um we deploy it with cube", "control on halyard"]);
        rows.ShouldAllBe(r => r.KeptRaw && r.Fixes.Count == 0);
        (await Seed.ReadApplicationCountAsync(id, termId)).ShouldBe(0);
    }

    [Test]
    public async Task Split_WhenTheCutFallsBackToRaw_ShouldLowerTheCardsVocabularyFixes()
    {
        var (id, _) = await ArrangeReadyAsync(change: row => row.VocabularyFixes = 1);

        await SplitAsync(id, 0, RAW.IndexOf("control", StringComparison.Ordinal));

        (await Seed.ReadAsync(id))!.VocabularyFixes.ShouldBe(0);
        var page = (await (await Client.GetAsync($"/api/recordings/{id}")).Content.ReadFromJsonAsync<JsonNode>())!;
        page["cleanup"]!["card"]!["vocabularyLabel"]!.GetValue<string>().ShouldBe("none");
    }

    [Test]
    public async Task Split_WhenTheCutIsSafe_ShouldKeepTheCardsVocabularyFixes()
    {
        var (id, _) = await ArrangeReadyAsync(change: row => row.VocabularyFixes = 1);

        await SplitAsync(id, 0, RAW.IndexOf("with", StringComparison.Ordinal));

        (await Seed.ReadAsync(id))!.VocabularyFixes.ShouldBe(1);
    }

    [Test]
    public async Task Split_OfTextWithoutSpacesInsideAFix_ShouldMakeBothHalvesRawAndKeptRaw()
    {
        const string raw = "วันนี้เราใช้คูเบอร์ เนติสทุกวัน";
        const string clean = "วันนี้เราใช้Kubernetesทุกวัน";
        var id = await UploadAsync(Client, raw);
        var termId = await Seed.TermAsync(await Seed.UserIdAsync(ADMIN_EMAIL), "Kubernetes", ["คูเบอร์ เนติส"]);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Ready, row => row.VocabularyFixes = 1);
        var start = clean.IndexOf("Kubernetes", StringComparison.Ordinal);
        await Seed.SegmentsAsync(id, new CleanSegment
        {
            Index = 0, Text = clean, ParagraphStart = true, Fixes = [new CleanSegmentFix(start, start + 10, termId, "คูเบอร์ เนติส", "Kubernetes", "mine")],
        });
        await Seed.ApplicationAsync(termId, id, 1);

        // The only space is inside the fix's raw words, so this cut lands inside the fix.
        var response = await SplitAsync(id, 0, raw.IndexOf("เนติส", StringComparison.Ordinal));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var rows = await Seed.ReadSegmentsAsync(id);
        rows.Select(r => r.Text).ShouldBe(["วันนี้เราใช้คูเบอร์", "เนติสทุกวัน"]);
        rows.ShouldAllBe(r => r.KeptRaw && r.Fixes.Count == 0);
        (await Seed.ReadApplicationCountAsync(id, termId)).ShouldBe(0);
    }

    [Test]
    public async Task Split_WhenNoRowHasCleanTextForTheLine_ShouldStillSplitTheRawLine()
    {
        var id = await UploadAsync(Client, RAW);

        var response = await SplitAsync(id, 0, RAW.IndexOf("with", StringComparison.Ordinal));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await Seed.ReadSegmentsAsync(id)).ShouldBeEmpty();
    }

    [Test]
    public async Task Split_WhileACleanUpRuns_ShouldAskForAnotherRun()
    {
        var (id, _) = await ArrangeReadyAsync(CleanTranscriptState.Running);

        (await SplitAsync(id, 0, RAW.IndexOf("with", StringComparison.Ordinal))).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await Seed.ReadAsync(id))!.RerunRequested.ShouldBeTrue();
    }

    [Test]
    public async Task Split_WhenNoCleanUpRuns_ShouldNotAskForAnotherRun()
    {
        var (id, _) = await ArrangeReadyAsync();

        await SplitAsync(id, 0, RAW.IndexOf("with", StringComparison.Ordinal));

        (await Seed.ReadAsync(id))!.RerunRequested.ShouldBeFalse();
    }

    [Test]
    public async Task Split_ShouldKeepCleanSegmentsInTheOrderOfTheRecordingsSegments()
    {
        var (id, _) = await ArrangeReadyAsync(segments: [new SegmentInput(0, 4000, RAW), new SegmentInput(4000, 8000, "second line here")]);
        await Seed.SegmentsAsync(id, new CleanSegment { Index = 1, Text = "Second line here.", ParagraphStart = true });

        await SplitAsync(id, 0, RAW.IndexOf("with", StringComparison.Ordinal));

        var page = (await (await Client.GetAsync($"/api/recordings/{id}")).Content.ReadFromJsonAsync<JsonNode>())!;
        var recording = page["segments"]!.AsArray().Select(s => s!["index"]!.GetValue<int>()).ToList();
        var clean = page["cleanup"]!["segments"]!.AsArray().Select(s => s!["index"]!.GetValue<int>()).ToList();
        recording.ShouldBe([0, 2, 1]);
        clean.ShouldBe(recording);
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Partial_ShouldListTheFailedPartsLinesAsRawInTimeOrder(bool changes)
    {
        var id = await UploadAsync(Client, [new SegmentInput(0, 1000, "first line"), new SegmentInput(1000, 2000, "um second line"), new SegmentInput(2000, 3000, "third line")]);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Partial, row => row.FailedParts = [new FailedPart(0, 1, 1)]);
        await Seed.SegmentsAsync(id, new CleanSegment { Index = 2, Text = "Third line.", ParagraphStart = true }, new CleanSegment { Index = 0, Text = "First line.", ParagraphStart = true });

        JsonArray lines;
        if (changes)
        {
            lines = (await (await Client.GetAsync($"/api/recordings/{id}/cleanup/changes")).Content.ReadFromJsonAsync<JsonNode>())!["segments"]!.AsArray();
            lines.Select(l => l!["index"]!.GetValue<int>()).ShouldBe([0, 1, 2]);
            lines[1]!["tokens"]!.AsArray().ShouldAllBe(t => t!["kind"]!.GetValue<string>() == "same");
            string.Join(" ", lines[1]!["tokens"]!.AsArray().Select(t => t!["text"]!.GetValue<string>())).ShouldBe("um second line");
            return;
        }

        lines = (await (await Client.GetAsync($"/api/recordings/{id}/cleanup")).Content.ReadFromJsonAsync<JsonNode>())!["segments"]!.AsArray();
        lines.Select(l => l!["index"]!.GetValue<int>()).ShouldBe([0, 1, 2]);
        lines[1]!["text"]!.GetValue<string>().ShouldBe("um second line");
        lines[1]!["keptRaw"]!.GetValue<bool>().ShouldBeTrue();
        lines[1]!["paragraphStart"]!.GetValue<bool>().ShouldBeFalse();
        lines[1]!["fixes"]!.AsArray().ShouldBeEmpty();
        lines[0]!["keptRaw"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task Split_OfTextWithoutSpaces_ShouldCutTheCleanTextAtTheMatchingCharacters()
    {
        const string raw = "สวัสดีครับ วันนี้เรามาคุยกัน";
        var id = await UploadAsync(Client, raw);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Ready);
        await Seed.SegmentsAsync(id, new CleanSegment { Index = 0, Text = "สวัสดีครับ วันนี้เรามาคุยกัน", ParagraphStart = true });

        (await SplitAsync(id, 0, raw.IndexOf("วัน", 5, StringComparison.Ordinal))).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await Seed.ReadSegmentsAsync(id)).Select(r => r.Text).ShouldBe(["สวัสดีครับ", "วันนี้เรามาคุยกัน"]);
    }

    private async Task<(Guid Id, Guid TermId)> ArrangeReadyAsync(CleanTranscriptState state = CleanTranscriptState.Ready, SegmentInput[]? segments = null, Action<CleanTranscript>? change = null)
    {
        var id = await UploadAsync(Client, segments ?? [new SegmentInput(0, 4200, RAW)]);
        var owner = await Seed.UserIdAsync(ADMIN_EMAIL);
        var termId = await Seed.TermAsync(owner, "kubectl", ["cube control"]);
        await Seed.TranscriptAsync(id, state, change);
        var start = CLEAN.IndexOf("kubectl", StringComparison.Ordinal);
        await Seed.SegmentsAsync(id, new CleanSegment
        {
            Index = 0,
            Text = CLEAN,
            ParagraphStart = true,
            Fixes = [new CleanSegmentFix(start, start + 7, termId, "cube control", "kubectl", "mine")],
        });
        await Seed.ApplicationAsync(termId, id, 1);
        return (id, termId);
    }

    private Task<HttpResponseMessage> SplitAsync(Guid id, int index, int atChar)
        => Client.PostAsJsonAsync($"/api/recordings/{id}/segments/{index}/split", new { atChar, toSpeakerId = (Guid?)null });

    private async Task<string> TxtAsync(Guid id)
        => await (await Client.GetAsync($"/api/recordings/{id}/transcript?format=txt&version=clean")).Content.ReadAsStringAsync();
}
