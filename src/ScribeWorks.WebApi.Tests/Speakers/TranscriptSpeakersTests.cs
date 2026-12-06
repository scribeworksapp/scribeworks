using System.Net;
using ScribeWorks.WebApi.Features.Recordings.Contracts;

namespace ScribeWorks.WebApi.Tests.Speakers;

// The four transcript downloads carry the effective speaker of each line. Lines are 0 "Okay, let's start with the roadmap.",
// 1 "First item is the mobile release." and 2 "Thanks everyone." unless a test makes its own.
[TestFixture]
public class TranscriptSpeakersTests : SpeakersFixture
{
    private async Task<Guid> RecordingAsync(string externalId, params (int number, string? name, int[] indexes)[] speakers)
    {
        var id = await CreateAsync(Client, NewRequest(externalId));
        await SeedSpeakersAsync(id, speakers);
        return id;
    }

    private async Task<string> DownloadAsync(Guid id, string format)
    {
        var response = await Client.GetAsync($"/api/recordings/{id}/transcript?format={format}");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return await response.Content.ReadAsStringAsync();
    }

    [Test]
    public async Task Txt_ShouldStartEachTurnWithTheSpeakersLabel()
    {
        var id = await RecordingAsync("tsp-txt", (1, "Joel", [0, 1]), (2, "Lena Fischer", [2]));

        (await DownloadAsync(id, "txt")).ShouldBe(
            "Joel: Okay, let's start with the roadmap.\nFirst item is the mobile release.\n\nLena Fischer: Thanks everyone.\n");
    }

    [Test]
    public async Task Md_ShouldStartEachTurnWithTheLabelInBold()
    {
        var id = await RecordingAsync("tsp-md", (1, "Joel", [0, 1]), (2, null, [2]));

        var body = await DownloadAsync(id, "md");

        body.ShouldContain("**Joel**\n\n[00:00] Okay, let's start with the roadmap.\n[00:04] First item is the mobile release.\n\n**Speaker 2**\n\n[1:02:02] Thanks everyone.");
    }

    [Test]
    public async Task Srt_ShouldPrefixEachCueWithTheLabel()
    {
        var id = await RecordingAsync("tsp-srt", (1, "Joel", [0]), (2, "Lena Fischer", [1, 2]));

        var body = await DownloadAsync(id, "srt");

        body.ShouldStartWith("1\n00:00:00,000 --> 00:00:04,200\nJoel: Okay, let's start with the roadmap.\n\n2\n00:00:04,200 --> 00:00:09,800\nLena Fischer: First item is the mobile release.\n");
        body.ShouldContain("3\n01:02:02,000 --> 01:02:03,000\nLena Fischer: Thanks everyone.");
    }

    [Test]
    public async Task Vtt_ShouldUseAVoiceTagPerCue()
    {
        var id = await RecordingAsync("tsp-vtt", (1, "Joel <J> & Co", [0]), (2, null, [1, 2]));

        var body = await DownloadAsync(id, "vtt");

        body.ShouldStartWith("WEBVTT\n\n00:00:00.000 --> 00:00:04.200\n<v Joel &lt;J&gt; &amp; Co>Okay, let's start with the roadmap.</v>\n");
        body.ShouldContain("<v Speaker 2>First item is the mobile release.</v>");
        body.ShouldContain("<v Speaker 2>Thanks everyone.</v>");
    }

    [Test]
    public async Task Download_WhenUnnamed_ShouldSaySpeakerN()
    {
        var id = await RecordingAsync("tsp-unnamed", (3, null, [0, 1, 2]));

        (await DownloadAsync(id, "txt")).ShouldStartWith("Speaker 3: Okay, let's start with the roadmap.\n");
    }

    [Test]
    public async Task Download_WhenMergedOrHandMoved_ShouldUseTheEffectiveSpeaker()
    {
        var id = await RecordingAsync("tsp-effective", (1, "Joel", [0]), (2, "Lena", [1]), (3, "Mara", [2]));
        await SetMergedAsync(id, 3, 1);
        await SetHandSpeakerAsync(id, 1, 1);

        (await DownloadAsync(id, "txt")).ShouldBe(
            "Joel: Okay, let's start with the roadmap.\nFirst item is the mobile release.\nThanks everyone.\n");
    }

    [Test]
    public async Task Download_WhenASegmentHasNoSpeaker_ShouldLeaveItUnlabelled()
    {
        var id = await RecordingAsync("tsp-none", (1, "Joel", [0]), (2, "Lena", [2]));

        (await DownloadAsync(id, "txt")).ShouldBe("Joel: Okay, let's start with the roadmap.\n\nFirst item is the mobile release.\n\nLena: Thanks everyone.\n");
        (await DownloadAsync(id, "srt")).ShouldContain("2\n00:00:04,200 --> 00:00:09,800\nFirst item is the mobile release.\n");
        (await DownloadAsync(id, "vtt")).ShouldContain("00:00:04.200 --> 00:00:09.800\nFirst item is the mobile release.\n");
    }

    [Test]
    public async Task Download_WhenSpeakersAreStillBeingFound_ShouldExportWhatIsStored()
    {
        var id = await RecordingAsync("tsp-running", (1, "Joel", [0, 1, 2]));
        await SetStateAsync(id, Features.Speakers.Data.SpeakersState.Running, 40);

        (await DownloadAsync(id, "txt")).ShouldStartWith("Joel: Okay");
    }

    [Test]
    public async Task Download_ShouldListLinesInOrderOfStartTime()
    {
        var request = NewRequest("tsp-order") with
        {
            Segments = [new SegmentInput(5000, 6000, "Second."), new SegmentInput(1000, 2000, "First."), new SegmentInput(5000, 6500, "Third.")],
        };
        var id = await CreateAsync(Client, request);
        await SeedSpeakersAsync(id, (1, "Joel", [0, 1, 2]));

        (await DownloadAsync(id, "txt")).ShouldBe("Joel: First.\nSecond.\nThird.\n");
    }
}
