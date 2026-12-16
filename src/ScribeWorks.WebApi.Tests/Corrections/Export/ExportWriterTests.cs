using System.Buffers.Binary;
using System.Text;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Corrections.Export;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Corrections.Export;

// The writer behind GET /api/admin/corrections/export, handed a selection through FakeCorrectionsExport, with real audio cut by ffmpeg.
[TestFixture]
public class ExportWriterTests : ExportWriterFixture
{
    private const int SAMPLE_RATE = 16000;
    private const long LATE_MS = 3_723_000 - 1000;

    [SetUp]
    public void NeedFfmpeg() => EngineRequirements.RequireFfmpeg();

    private static double SecondsOf(byte[] wav) => (wav.Length - 44) / 2.0 / SAMPLE_RATE;

    private static ExportSelection One(string key, params ExportLine[] lines) => new(90, [new ExportRecording("r0001", "p01", key, lines)], []);

    private static JsonNode? LeftOutOf(ExportZip zip, string reason)
        => zip.Summary["left_out"]!.AsArray().SingleOrDefault(l => l!["reason"]!.GetValue<string>() == reason);

    [Test]
    public async Task Export_WhenTwoLines_ShouldWriteTwoClipsThenManifestThenSummary()
    {
        var key = await AudioKeyAsync(TestWav.Tone(10));
        Selection = One(key, Line(0, 0, 4200), Line(1, 4200, 9800));

        var zip = await ExportAsync();

        zip.Names.ShouldBe(["audio/r0001-l0000.wav", "audio/r0001-l0001.wav", "manifest.jsonl", "export.json"]);
        foreach (var (name, wav) in zip.Wavs)
        {
            Encoding.ASCII.GetString(wav, 0, 4).ShouldBe("RIFF");
            BinaryPrimitives.ReadInt16LittleEndian(wav.AsSpan(22)).ShouldBe((short)1);
            BinaryPrimitives.ReadInt32LittleEndian(wav.AsSpan(24)).ShouldBe(SAMPLE_RATE);
            BinaryPrimitives.ReadInt16LittleEndian(wav.AsSpan(34)).ShouldBe((short)16);
            name.ShouldStartWith("audio/");
        }

        // The second clip starts at 4.2 s, so its samples are the source's from index 67200.
        var source = TestWav.Tone(10);
        zip.Wavs["audio/r0001-l0001.wav"].AsSpan(44, 320).SequenceEqual(source.AsSpan(44 + 67200 * 2, 320)).ShouldBeTrue();
        zip.Wavs["audio/r0001-l0000.wav"].AsSpan(44, 320).SequenceEqual(source.AsSpan(44, 320)).ShouldBeTrue();
        SecondsOf(zip.Wavs["audio/r0001-l0000.wav"]).ShouldBe(4.2, 0.02);
        SecondsOf(zip.Wavs["audio/r0001-l0001.wav"]).ShouldBe(5.6, 0.02);
        zip.Manifest.Count.ShouldBe(2);
        zip.ManifestText.ShouldEndWith("\n");
        var second = zip.Manifest[1];
        second["audio_filepath"]!.GetValue<string>().ShouldBe("audio/r0001-l0001.wav");
        second["duration"]!.GetValue<double>().ShouldBe(SecondsOf(zip.Wavs["audio/r0001-l0001.wav"]), 0.0005);
        second["offset"]!.GetValue<double>().ShouldBe(4.2);
        second["text"]!.GetValue<string>().ShouldBe("we use kubectl daily");
        second["heard_text"]!.GetValue<string>().ShouldBe("we use cube control daily");
        second["id"]!.GetValue<string>().ShouldBe("r0001-l0001");
        second["recording"]!.GetValue<string>().ShouldBe("r0001");
        second["person"]!.GetValue<string>().ShouldBe("p01");
        second["line"]!.GetValue<int>().ShouldBe(1);
        second["transcribed"]!.GetValue<string>().ShouldBe("upload");
        zip.Summary["format"]!.GetValue<string>().ShouldBe("scribeworks-corrections");
        zip.Summary["lines"]!.GetValue<int>().ShouldBe(2);
        zip.Summary["recordings"]!.GetValue<int>().ShouldBe(1);
        zip.Summary["people"]!.GetValue<int>().ShouldBe(1);
        zip.Summary["audio_seconds"]!.GetValue<double>().ShouldBe(9.8, 0.05);
        zip.Summary["left_out"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task Export_WhenLineRunsPastTheAudio_ShouldWriteAShorterClip()
    {
        var key = await AudioKeyAsync(TestWav.Tone(10));
        Selection = One(key, Line(0, 8000, 12000));

        var zip = await ExportAsync();

        var seconds = SecondsOf(zip.Wavs["audio/r0001-l0000.wav"]);
        seconds.ShouldBe(2.0, 0.05);
        zip.Manifest.Single()["duration"]!.GetValue<double>().ShouldBe(seconds, 0.0005);
        zip.Summary["left_out"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task Export_WhenLineStartsPastTheAudio_ShouldLeaveItOutAsUnreadable()
    {
        var key = await AudioKeyAsync(TestWav.Tone(10));
        Selection = One(key, Line(2, LATE_MS, LATE_MS + 1000));

        var zip = await ExportAsync();

        zip.Names.ShouldBe(["manifest.jsonl", "export.json"]);
        zip.Manifest.ShouldBeEmpty();
        zip.Summary["lines"]!.GetValue<int>().ShouldBe(0);
        zip.Summary["recordings"]!.GetValue<int>().ShouldBe(0);
        zip.Summary["people"]!.GetValue<int>().ShouldBe(0);
        LeftOutOf(zip, "audio_unreadable")!["lines"]!.GetValue<int>().ShouldBe(1);
    }

    [Test]
    public async Task Export_WhenAudioIsNotDecodable_ShouldLeaveItOutAsUnreadable()
    {
        var key = await AudioKeyAsync([1, 2, 3], "audio/mp4");
        Selection = One(key, Line(0, 0, 4200), Line(1, 4200, 9800));

        var zip = await ExportAsync();

        zip.Wavs.ShouldBeEmpty();
        LeftOutOf(zip, "audio_unreadable")!["lines"]!.GetValue<int>().ShouldBe(2);
    }

    [Test]
    public async Task Export_WhenBlobIsMissing_ShouldLeaveOutAudioMissing()
    {
        Selection = One("no-such-blob", Line(0, 0, 4200), Line(1, 4200, 9800));

        var zip = await ExportAsync();

        zip.Wavs.ShouldBeEmpty();
        zip.Manifest.ShouldBeEmpty();
        LeftOutOf(zip, "audio_missing")!["lines"]!.GetValue<int>().ShouldBe(2);
    }

    [Test]
    public async Task Export_WhenSelectionLeftLinesOut_ShouldMergeReasonsInOrder()
    {
        var key = await AudioKeyAsync(TestWav.Tone(10));
        Selection = new ExportSelection(
            90,
            [
                new ExportRecording("r0001", "p01", key, [Line(0, 0, 1000)]),
                new ExportRecording("r0002", "p02", "no-such-blob", [Line(0, 0, 1000)]),
            ],
            [new ExportLeftOut("no_time_span", 3), new ExportLeftOut("split_cut", 2), new ExportLeftOut("history_inconsistent", 0)]);

        var zip = await ExportAsync();

        zip.Summary["left_out"]!.AsArray().Select(l => $"{l!["reason"]}:{l["lines"]}").ShouldBe(["split_cut:2", "no_time_span:3", "audio_missing:1"]);
        zip.Summary["recordings"]!.GetValue<int>().ShouldBe(1);
        zip.Summary["people"]!.GetValue<int>().ShouldBe(1);
    }

    [Test]
    public async Task Export_WhenNothingSelected_ShouldWriteAnEmptyManifest()
    {
        Selection = new ExportSelection(90, [], []);

        var zip = await ExportAsync();

        zip.Names.ShouldBe(["manifest.jsonl", "export.json"]);
        zip.ManifestText.ShouldBeEmpty();
        zip.Summary["lines"]!.GetValue<int>().ShouldBe(0);
        zip.Summary["audio_seconds"]!.GetValue<double>().ShouldBe(0);
    }

    [Test]
    public async Task ManifestLine_WhenWritten_ShouldMatchGoldenShape()
    {
        var key = await AudioKeyAsync(TestWav.Tone(10));
        Selection = One(key, Line(12, 1200, 5520));

        var zip = await ExportAsync();

        ContractShape.AssertMatches(zip.Manifest.Single(), "admin-corrections/export-manifest-line.json");
        ContractShape.AssertMatches(zip.Summary, "admin-corrections/export-summary.json");
        zip.Manifest.Single()["changes"]!.AsArray().Count.ShouldBe(1);
    }

    [Test]
    public async Task Export_WhenTextIsThai_ShouldWriteItUnescaped()
    {
        var key = await AudioKeyAsync(TestWav.Tone(10));
        Selection = One(key, Line(0, 0, 1000, text: "สวัสดีครับ", language: "th"));

        var zip = await ExportAsync();

        zip.ManifestText.ShouldContain("สวัสดีครับ");
        zip.ManifestText.ShouldNotContain("\\u0E");
    }
}
