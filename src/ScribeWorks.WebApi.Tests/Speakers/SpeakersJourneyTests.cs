using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Speakers;

// The whole speakers journey through the public API, with only the engine faked: upload, the job, the view and every edit.
// The recording has six lines of five seconds: 0 and 1, 2 and 3, 4 and 5 are said by three voices (clusters 0, 1 and 2).
[TestFixture]
public class SpeakersJourneyTests : SpeakersApiFixture
{
    private static readonly SpeakerTurn[] ThreeVoices = [new(0, 10_000, 0), new(10_000, 20_000, 1), new(20_000, 30_000, 2)];

    [SetUp]
    public void ResetTheEngine()
    {
        Diarizer.Release();
        Diarizer.ScriptProgress();
        Diarizer.Script(ThreeVoices);
    }

    [TearDown]
    public void ReleaseTheGate() => Diarizer.Release();

    [Test]
    public async Task Journey_UploadIdentifyNameMergeUndoMoveSplit_ShouldShowEachStepInTheView()
    {
        var id = await UploadAsync("journey-edits");
        var view = await ViewAsync(id);
        AssertGoldenShape(view);
        RowNumbers(view).ShouldBe([1, 2, 3]);
        Names(view).ShouldBe(["Speaker 1", "Speaker 2", "Speaker 3"]);
        SegmentSpeakers(view).ShouldBe([1, 1, 2, 2, 3, 3]);
        view["speakers"]!["timeline"]!.AsArray().Count.ShouldBe(3);
        view["speakers"]!["rows"]!.AsArray().ShouldAllBe(r => r!["samples"]!.AsArray().Count > 0);

        // Name.
        var one = SpeakerId(view, 1);
        view = await AfterAsync(id, Client.PatchAsJsonAsync($"/api/recordings/{id}/speakers/{one}", new { name = "Joel" }));
        Names(view).ShouldBe(["Joel", "Speaker 2", "Speaker 3"]);
        view["speakers"]!["rows"]![0]!["initials"]!.GetValue<string>().ShouldBe("J");
        view["speakers"]!["fixesLabel"]!.GetValue<string>().ShouldNotBeNullOrWhiteSpace();

        // Merge speaker 3 into 2, then undo it.
        var two = SpeakerId(view, 2);
        var three = SpeakerId(view, 3);
        view = await AfterAsync(id, Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/{three}/merge", new { intoSpeakerId = two }));
        RowNumbers(view).ShouldBe([1, 2]);
        SegmentSpeakers(view).ShouldBe([1, 1, 2, 2, 2, 2]);
        view = await AfterAsync(id, Client.PostAsync($"/api/recordings/{id}/speakers/{three}/unmerge", null));
        RowNumbers(view).ShouldBe([1, 2, 3]);
        SegmentSpeakers(view).ShouldBe([1, 1, 2, 2, 3, 3]);

        // Move line 1 to speaker 2.
        view = await AfterAsync(id, Client.PostAsJsonAsync($"/api/recordings/{id}/segments/move", new { indexes = new[] { 1 }, toSpeakerId = two }));
        SegmentSpeakers(view).ShouldBe([1, 2, 2, 2, 3, 3]);

        // Split line 0 ("Okay, let's start with the roadmap.") before "let's" and give the second part to a new speaker.
        view = await AfterAsync(id, Client.PostAsJsonAsync($"/api/recordings/{id}/segments/0/split", new { atChar = 6, toSpeakerId = (Guid?)null }));
        view["segments"]!.AsArray().Count.ShouldBe(7);
        RowNumbers(view).ShouldBe([1, 2, 3, 4]);
        var split = view["segments"]!.AsArray().Single(s => s!["index"]!.GetValue<int>() == 6)!;
        split["text"]!.GetValue<string>().ShouldBe("let's start with the roadmap.");
        split["speakerId"]!.GetValue<Guid>().ShouldBe(SpeakerId(view, 4));
        view["segments"]![0]!["text"]!.GetValue<string>().ShouldBe("Okay,");
    }

    [Test]
    public async Task Journey_IdentifyAgainKeepingFixes_ShouldKeepNamesAndMoves()
    {
        var id = await UploadAsync("journey-keep");
        var view = await ViewAsync(id);
        var two = SpeakerId(view, 2);
        await AfterAsync(id, Client.PatchAsJsonAsync($"/api/recordings/{id}/speakers/{SpeakerId(view, 1)}", new { name = "Joel" }));
        await AfterAsync(id, Client.PatchAsJsonAsync($"/api/recordings/{id}/speakers/{two}", new { name = "Lena Fischer" }));
        await AfterAsync(id, Client.PostAsJsonAsync($"/api/recordings/{id}/segments/move", new { indexes = new[] { 1 }, toSpeakerId = two }));

        // The same voices again: every line of a renamed speaker keeps its name, and the moved line stays moved.
        await IdentifyAsync(id, keepFixes: true);
        view = await ViewAsync(id);
        Labels(view).ShouldBe(["Joel", "Lena Fischer", "Lena Fischer", "Lena Fischer", "Speaker 3", "Speaker 3"]);
        Names(view).ShouldBe(["Joel", "Lena Fischer", "Speaker 3"]);

        // The third voice is gone: its speaker goes, and the two others keep their names on every line.
        Diarizer.Script(new SpeakerTurn(0, 10_000, 0), new SpeakerTurn(10_000, 20_000, 1));
        await IdentifyAsync(id, keepFixes: true);
        view = await ViewAsync(id);
        Names(view).ShouldBe(["Joel", "Lena Fischer"]);
        Labels(view).ShouldBe(["Joel", "Lena Fischer", "Lena Fischer", "Lena Fischer", "", ""]);
    }

    [Test]
    public async Task Journey_IdentifyAgainKeepingFixes_ShouldPassTheExpectedCount()
    {
        var id = await UploadAsync("journey-count");

        await IdentifyAsync(id, keepFixes: true, expectedSpeakers: 3);

        Diarizer.Calls[^1].ExpectedSpeakers.ShouldBe(3);
    }

    [Test]
    public async Task Journey_StartOver_ShouldClearThem()
    {
        var id = await UploadAsync("journey-start-over");
        var view = await ViewAsync(id);
        var two = SpeakerId(view, 2);
        await AfterAsync(id, Client.PatchAsJsonAsync($"/api/recordings/{id}/speakers/{SpeakerId(view, 1)}", new { name = "Joel" }));
        await AfterAsync(id, Client.PostAsJsonAsync($"/api/recordings/{id}/segments/move", new { indexes = new[] { 1 }, toSpeakerId = two }));

        await IdentifyAsync(id, keepFixes: false);

        view = await ViewAsync(id);
        // Numbers are never reused, so a fresh run starts at 4. The name is gone and the moved line is back with its neighbour.
        Names(view).ShouldBe(["Speaker 4", "Speaker 5", "Speaker 6"]);
        SegmentSpeakers(view).ShouldBe([4, 4, 5, 5, 6, 6]);
        view["speakers"]!["fixesLabel"].ShouldBeNull();
    }

    [Test]
    public async Task Journey_Download_ShouldCarryTheNamesAfterEdits()
    {
        var id = await UploadAsync("journey-download");
        var view = await ViewAsync(id);
        await AfterAsync(id, Client.PatchAsJsonAsync($"/api/recordings/{id}/speakers/{SpeakerId(view, 1)}", new { name = "Joel" }));
        await AfterAsync(id, Client.PatchAsJsonAsync($"/api/recordings/{id}/speakers/{SpeakerId(view, 2)}", new { name = "Lena Fischer" }));
        await AfterAsync(id, Client.PostAsJsonAsync($"/api/recordings/{id}/segments/move", new { indexes = new[] { 1 }, toSpeakerId = SpeakerId(view, 2) }));

        var txt = await DownloadAsync(id);

        txt.ShouldBe(
            "Joel: Okay, let's start with the roadmap.\n\n"
            + "Lena Fischer: First item is the mobile release.\nI think we should ship on Friday.\nThat works for me, let's confirm it.\n\n"
            + "Speaker 3: Thanks everyone for joining today.\nSee you all next week.\n");
    }

    // Red until SCR-399 is fixed: the export groups turns by label text, so two speakers with one name become one turn.
    [Test]
    public async Task Journey_WhenTwoSpeakersShareAName_ShouldKeepTheirTurnsApartInTheDownload()
    {
        var id = await UploadAsync("journey-same-name");
        var view = await ViewAsync(id);
        await AfterAsync(id, Client.PatchAsJsonAsync($"/api/recordings/{id}/speakers/{SpeakerId(view, 1)}", new { name = "Sam" }));
        await AfterAsync(id, Client.PatchAsJsonAsync($"/api/recordings/{id}/speakers/{SpeakerId(view, 2)}", new { name = "Sam" }));

        var txt = await DownloadAsync(id);

        txt.ShouldStartWith("Sam: Okay, let's start with the roadmap.\nFirst item is the mobile release.\n\nSam: I think we should ship on Friday.");
    }

    [Test]
    public async Task Journey_WhenTheEngineFails_ShouldShowFailedThenRetryToDone()
    {
        Diarizer.ScriptFailure("The audio is too short to tell voices apart.");
        var id = await UploadAsync("journey-failed", SpeakersStateWord.Failed);
        var view = await ViewAsync(id);
        ContractShape.AssertMatches(view, "speakers/recording-page-failed.json");
        view["speakers"]!["errorLabel"]!.GetValue<string>().ShouldBe("The audio is too short to tell voices apart.");
        view["speakers"]!["rows"]!.AsArray().ShouldBeEmpty();

        Diarizer.Script(ThreeVoices);
        await IdentifyAsync(id, keepFixes: false);

        view = await ViewAsync(id);
        view["speakers"]!["state"]!.GetValue<string>().ShouldBe("done");
        view["speakers"]!["errorLabel"].ShouldBeNull();
        RowNumbers(view).ShouldBe([1, 2, 3]);
    }

    private static class SpeakersStateWord
    {
        public const string Done = "done";
        public const string Failed = "failed";
    }

    private async Task<Guid> UploadAsync(string externalId, string waitFor = SpeakersStateWord.Done)
    {
        var request = NewRequest(externalId) with
        {
            Segments =
            [
                new SegmentInput(0, 5000, "Okay, let's start with the roadmap."),
                new SegmentInput(5000, 10_000, "First item is the mobile release."),
                new SegmentInput(10_000, 15_000, "I think we should ship on Friday."),
                new SegmentInput(15_000, 20_000, "That works for me, let's confirm it."),
                new SegmentInput(20_000, 25_000, "Thanks everyone for joining today."),
                new SegmentInput(25_000, 30_000, "See you all next week."),
            ],
        };
        var id = await CreateAsync(Client, request);
        (await PutAudioAsync(Client, id, new byte[2048])).EnsureSuccessStatusCode();
        await WaitForStateAsync(id, waitFor);
        return id;
    }

    private async Task IdentifyAsync(Guid id, bool keepFixes, int? expectedSpeakers = null)
    {
        var response = await Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/identify", new { keepFixes, expectedSpeakers });
        response.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        (await JsonOf(response))!["speakers"]!["state"]!.GetValue<string>().ShouldBe("queued");
        await WaitForStateAsync(id, SpeakersStateWord.Done);
    }

    // A K3 reply and a fresh GET must agree, and both must match the golden shape.
    private async Task<JsonNode> AfterAsync(Guid id, Task<HttpResponseMessage> call)
    {
        var response = await call;
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var reply = (await JsonOf(response))!;
        var fresh = await ViewAsync(id);
        JsonNode.DeepEquals(reply, fresh).ShouldBeTrue($"reply:\n{reply}\nfresh GET:\n{fresh}");
        AssertGoldenShape(reply);
        return reply;
    }

    // fixesLabel is null until someone edits, and the golden holds the string it has afterwards.
    private static void AssertGoldenShape(JsonNode view)
    {
        var shaped = view.DeepClone();
        shaped["speakers"]!["fixesLabel"] ??= "You named 1 speaker.";
        ContractShape.AssertMatches(shaped, "speakers/recording-page-speakers.json");
    }

    private async Task<JsonNode> ViewAsync(Guid id) => (await JsonOf(await Client.GetAsync($"/api/recordings/{id}")))!;

    private async Task<string> DownloadAsync(Guid id)
    {
        var response = await Client.GetAsync($"/api/recordings/{id}/transcript?format=txt");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return await response.Content.ReadAsStringAsync();
    }

    // The only wait in this file: a short, bounded loop on what the public API says.
    private async Task WaitForStateAsync(Guid id, string state)
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        using var ticks = new PeriodicTimer(TimeSpan.FromMilliseconds(20));
        var current = (await ViewAsync(id))["speakers"]!["state"]!.GetValue<string>();
        try
        {
            while (current != state)
            {
                await ticks.WaitForNextTickAsync(deadline.Token);
                current = (await ViewAsync(id))["speakers"]!["state"]!.GetValue<string>();
            }
        }
        catch (OperationCanceledException)
        {
            // Out of time: the assertion below says where the recording stayed.
        }

        current.ShouldBe(state);
    }

    private static IEnumerable<JsonNode> Rows(JsonNode view) => view["speakers"]!["rows"]!.AsArray().Select(r => r!);

    private static List<int> RowNumbers(JsonNode view) => [.. Rows(view).Select(r => r["number"]!.GetValue<int>()).Order()];

    // The labels of the speakers, in the order of their numbers.
    private static List<string> Names(JsonNode view) => [.. Rows(view).OrderBy(r => r["number"]!.GetValue<int>()).Select(r => r["label"]!.GetValue<string>())];

    private static Guid SpeakerId(JsonNode view, int number) => Rows(view).Single(r => r["number"]!.GetValue<int>() == number)["id"]!.GetValue<Guid>();

    // The number of the speaker of each line, in order.
    private static List<int> SegmentSpeakers(JsonNode view)
    {
        var numbers = Rows(view).ToDictionary(r => r["id"]!.GetValue<Guid>(), r => r["number"]!.GetValue<int>());
        return [.. view["segments"]!.AsArray().Select(s => numbers[s!["speakerId"]!.GetValue<Guid>()])];
    }

    // The label of the speaker of each line, in order.
    private static List<string> Labels(JsonNode view)
    {
        var labels = Rows(view).ToDictionary(r => r["id"]!.GetValue<Guid>(), r => r["label"]!.GetValue<string>());
        return [.. view["segments"]!.AsArray().Select(s => s!["speakerId"] is { } id ? labels[id.GetValue<Guid>()] : "")];
    }
}
