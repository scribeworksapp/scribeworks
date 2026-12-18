using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Engine.Local;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Tests.Speakers.Engine;
using ScribeWorks.WebApi.Tests.Transcription.Fakes;

namespace ScribeWorks.WebApi.Tests.Transcription.Engine;

// The local sessions on the test speech model: sherpa-onnx's Whisper tiny, which src/tools/fetch-test-speech-model.sh puts in
// $SCRIBEWORKS_MODELS_PATH/test-whisper-tiny with the archive's own clip and expected text. Ignored locally when it is missing;
// SCRIBEWORKS_REQUIRE_ENGINE=1 (CI) turns that into a failure. No ffmpeg: the clip is read as a 16 kHz WAV directly.
[TestFixture]
[NonParallelizable]
public class LocalSpeechSessionTests
{
    private const string FOLDER_NAME = "test-whisper-tiny";

    // Whisper tiny is multilingual, so it can be told a language; the list is what the session may hand the engine.
    private static readonly LocalSpeechModel TinyModel = new(
        "test-whisper-tiny",
        "Whisper tiny · int8",
        SpeechEngineKind.Whisper,
        ["en", "de"],
        "2 languages",
        "k2-fsa/sherpa-onnx",
        new string('0', 40),
        [
            new("tiny-encoder.int8.onnx", "https://example.invalid/e", 1, new string('0', 64)),
            new("tiny-decoder.int8.onnx", "https://example.invalid/d", 1, new string('0', 64)),
            new("tiny-tokens.txt", "https://example.invalid/t", 1, new string('0', 64)),
        ],
        MinMemoryBytes: 0);

    [Test, CancelAfter(120000)]
    public async Task Transcribe_TheArchivesClip_ShouldGiveItsWordsAndTheSameTextEveryRun()
    {
        var (folder, clip, expected) = Requirements();
        await using var session = LocalSpeechSession.Open(TinyModel, folder);

        var first = await session.TranscribeAsync(clip, ["en"], CancellationToken.None);
        var second = await session.TranscribeAsync(clip, ["en"], CancellationToken.None);

        first.Text.ShouldNotBeNullOrWhiteSpace();
        first.Text.ToUpperInvariant().ShouldContain(expected.Split(' ').First(w => w.Length >= 7), Case.Insensitive);
        second.Text.ShouldBe(first.Text);
        first.Language.ShouldBe("en");
    }

    [Test, CancelAfter(120000)]
    public async Task Transcribe_WithAnUnknownLanguageCode_ShouldRunAsDetect()
    {
        var (folder, clip, _) = Requirements();
        await using var session = LocalSpeechSession.Open(TinyModel, folder);

        // "xx" isn't in the model's list, so the engine gets no language (detect) and the line carries none.
        var phrase = await session.TranscribeAsync(clip, ["xx"], CancellationToken.None);

        phrase.Text.ShouldNotBeNullOrWhiteSpace();
        phrase.Language.ShouldBeNull();
    }

    [Test, CancelAfter(120000)]
    public async Task Transcribe_AfterTheLanguageChanges_ShouldDecodeAsASessionOpenedInThatLanguage()
    {
        var (folder, clip, _) = Requirements();
        await using var german = LocalSpeechSession.Open(TinyModel, folder);
        await using var session = LocalSpeechSession.Open(TinyModel, folder);
        var fresh = await german.TranscribeAsync(clip, ["de"], CancellationToken.None);

        var before = await session.TranscribeAsync(clip, ["en"], CancellationToken.None);
        var changed = await session.TranscribeAsync(clip, ["de"], CancellationToken.None);
        var back = await session.TranscribeAsync(clip, ["en"], CancellationToken.None);

        changed.ShouldBe(fresh);
        changed.Language.ShouldBe("de");
        // The clip is English, so telling the model German changes what it writes: the change reached the engine.
        changed.Text.ShouldNotBe(before.Text);
        back.ShouldBe(before);
    }

    [Test, CancelAfter(120000)]
    public async Task Dispose_ShouldFreeTheRecognizerSoASecondSessionOpens()
    {
        var (folder, clip, _) = Requirements();
        var first = LocalSpeechSession.Open(TinyModel, folder);
        await first.TranscribeAsync(clip, ["en"], CancellationToken.None);
        await first.DisposeAsync();
        await first.DisposeAsync();

        await Should.ThrowAsync<ObjectDisposedException>(() => first.TranscribeAsync(clip, ["en"], CancellationToken.None));
        await using var second = LocalSpeechSession.Open(TinyModel, folder);
        (await second.TranscribeAsync(clip, ["en"], CancellationToken.None)).Text.ShouldNotBeNullOrWhiteSpace();
    }

    [Test, CancelAfter(120000)]
    public async Task Usage_ShouldBeTheAudioHeardWithNoCostAndFree()
    {
        var (folder, clip, _) = Requirements();
        await using var session = LocalSpeechSession.Open(TinyModel, folder);

        session.EngineLabel.ShouldBe("sherpa-onnx:test-whisper-tiny");
        session.Usage.ShouldBe(new SpeechUsage(0, null, CostSource.Free));
        await session.TranscribeAsync(clip, ["en"], CancellationToken.None);
        await session.TranscribeAsync([], ["en"], CancellationToken.None);

        session.Usage.AudioMs.ShouldBe((long)clip.Length * 1000 / 16000);
        session.Usage.CostUsd.ShouldBeNull();
        session.Usage.CostSource.ShouldBe(CostSource.Free);
    }

    [Test]
    public void Open_WithAMissingFile_ShouldBeUnavailableAndNameTheFile()
    {
        var empty = Directory.CreateTempSubdirectory().FullName;
        try
        {
            var error = Should.Throw<SpeechModelUnavailableException>(() => LocalSpeechSession.Open(TinyModel, empty));

            error.Message.ShouldContain("tiny-encoder.int8.onnx");
        }
        finally
        {
            Directory.Delete(empty, true);
        }
    }

    [Test]
    public async Task OpenAsync_ForAnUnknownOrCloudRef_ShouldBeUnavailable()
    {
        var sessions = new LocalSpeechSessions(new FakeModelCache());

        await Should.ThrowAsync<SpeechModelUnavailableException>(() => sessions.OpenAsync(SpeechModelRef.Local("no-such-model"), CancellationToken.None));
        await Should.ThrowAsync<SpeechModelUnavailableException>(() => sessions.OpenAsync(SpeechModelRef.Cloud(Guid.NewGuid(), "whisper-large-v3-int8"), CancellationToken.None));
    }

    [Test]
    public async Task OpenAsync_ForACatalogModelWhoseFilesAreNotThere_ShouldAskTheCacheAndBeUnavailable()
    {
        var cache = new FakeModelCache();
        var sessions = new LocalSpeechSessions(cache);

        await Should.ThrowAsync<SpeechModelUnavailableException>(() => sessions.OpenAsync(SpeechModelRef.Local("parakeet-tdt-0.6b-v3-int8"), CancellationToken.None));

        cache.Ensured.ShouldBe(["parakeet-tdt-0.6b-v3-int8"]);
    }

    private static (string Folder, float[] Clip, string Expected) Requirements()
    {
        var root = Environment.GetEnvironmentVariable(SpeakerModels.FOLDER_SETTING);
        var folder = root == null ? null : Path.Combine(root, FOLDER_NAME);
        var needed = new[] { "tiny-encoder.int8.onnx", "tiny-decoder.int8.onnx", "tiny-tokens.txt", "0.wav", "0.txt" };
        if (folder == null || needed.Any(name => !File.Exists(Path.Combine(folder, name))))
        {
            var reason = $"The test speech model is not in {folder ?? "$" + SpeakerModels.FOLDER_SETTING}. Run src/tools/fetch-test-speech-model.sh and set {SpeakerModels.FOLDER_SETTING} to its folder.";
            if (Environment.GetEnvironmentVariable(EngineRequirements.REQUIRE_SETTING) == "1")
            {
                throw new AssertionException($"{EngineRequirements.REQUIRE_SETTING}=1 and a requirement is unmet: {reason}");
            }

            Assert.Ignore(reason);
        }

        return (folder, ReadWav16k(Path.Combine(folder, "0.wav")), File.ReadAllText(Path.Combine(folder, "0.txt")).Trim());
    }

    // The archive's clips are 16 kHz mono 16-bit PCM; the data chunk is found by walking the RIFF chunks.
    private static float[] ReadWav16k(string path)
    {
        var bytes = File.ReadAllBytes(path);
        var at = 12;
        while (at + 8 <= bytes.Length)
        {
            var size = BitConverter.ToInt32(bytes, at + 4);
            if (System.Text.Encoding.ASCII.GetString(bytes, at, 4) == "data")
            {
                var samples = new float[size / 2];
                for (var i = 0; i < samples.Length; i++)
                {
                    samples[i] = BitConverter.ToInt16(bytes, at + 8 + i * 2) / 32768f;
                }

                return samples;
            }

            at += 8 + size + (size & 1);
        }

        throw new InvalidDataException($"No data chunk in {path}.");
    }
}
