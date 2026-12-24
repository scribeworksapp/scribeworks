using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Transcription;
using ScribeWorks.WebApi.Features.Transcription.Cutting;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Features.Transcription.Run;
using ScribeWorks.WebApi.Tests.Speakers.Engine;
using ScribeWorks.WebApi.Tests.Transcription.Fakes;

namespace ScribeWorks.WebApi.Tests.Transcription.Run;

// FileTranscription with the real cutting rules and real ffmpeg on a generated 3-minute file, and the fake speech models at the boundary.
[TestFixture]
public sealed class FileTranscriptionTests
{
    private static readonly SpeechModelRef MODEL = SpeechModelRef.Local("cohere-transcribe-v1-int8");

    private SpokenAudioFile _audio = null!;
    private FakeSpeechTranscribers _speech = null!;
    private CountingTranscribers _sessions = null!;
    private ProgressLog _progress = null!;

    [OneTimeSetUp]
    public void MakeAudio()
    {
        EngineRequirements.RequireFfmpeg();
        // One burst runs from 28 s to 32 s, across the edge of the first two decoding windows.
        _audio = new SpokenAudioFile(180, 8);
    }

    [OneTimeTearDown]
    public void DeleteAudio() => _audio?.Dispose();

    [SetUp]
    public void Fresh()
    {
        _speech = new FakeSpeechTranscribers();
        _sessions = new CountingTranscribers(_speech);
        _progress = new ProgressLog();
    }

    [Test]
    public async Task Run_ShouldReturnLinesInTimeOrderWithOurCutTimes()
    {
        var transcript = await RunAsync();

        transcript.Lines.Count.ShouldBe(_audio.BurstCount);
        for (var n = 0; n < transcript.Lines.Count; n++)
        {
            var (start, end) = _audio.Burst(n);
            var line = transcript.Lines[n];
            line.StartMs.ShouldBeInRange(start - 600, start + 600, $"line {n} starts where burst {n} does");
            line.EndMs.ShouldBeInRange(end - 100, end + 1500, $"line {n} ends where burst {n} does");
            line.Text.ShouldBe($"phrase {n}");
        }

        transcript.Lines.Select(l => l.StartMs).ShouldBe(transcript.Lines.Select(l => l.StartMs).Order());
    }

    [Test]
    public async Task PhraseAcrossTwoWindows_ShouldBeOneLine()
    {
        var transcript = await RunAsync();

        // The burst at 28 s to 32 s is the third; the windows are 30 s long.
        FileTranscription.WINDOW_MS.ShouldBe(30_000);
        transcript.Lines.Count(l => l.StartMs < 30_000 && l.EndMs > 30_000).ShouldBe(1);
        _speech.Calls.Count.ShouldBe(_audio.BurstCount);
    }

    [Test]
    public async Task Run_ShouldRaiseProgressToOneHundred()
    {
        await RunAsync();

        _progress.ShouldNotBeEmpty();
        _progress[^1].ShouldBe(100);
        _progress.ShouldBe(_progress.Order());
        _progress.Count(p => p < 100).ShouldBeGreaterThan(5, "progress follows the audio, not just the end");
    }

    [Test]
    public async Task CancelledMidway_ShouldReturnNoResultAndCloseTheSession()
    {
        using var cancel = new CancellationTokenSource();
        _progress = new CancelAtHalf(cancel);

        await Should.ThrowAsync<OperationCanceledException>(RunAsync(cancel.Token));

        _sessions.Disposed.ShouldBe(1);
        _speech.Calls.Count.ShouldBeInRange(1, _audio.BurstCount - 1);
    }

    [Test]
    public async Task Run_ShouldTakeTheEngineLabelAndUsageFromTheSession()
    {
        var transcript = await RunAsync();

        transcript.EngineLabel.ShouldBe("fake-local");
        transcript.Usage.AudioMs.ShouldBe(_speech.Calls.Sum(c => (long)c.SampleCount) / 16);
        transcript.Usage.AudioMs.ShouldBeGreaterThan(0);
        transcript.TranscribingMs.ShouldBeGreaterThanOrEqualTo(0);
        _sessions.Opened.ShouldBe(1);
        _sessions.Disposed.ShouldBe(1);
    }

    [Test]
    public async Task PhraseThatFails_ShouldFailTheRunWithThatExceptionAndCloseTheSession()
    {
        var failure = new TranscriptionFailedException("The model stopped.", retryable: true);
        _speech.ScriptFailure(failure);

        var thrown = await Should.ThrowAsync<TranscriptionFailedException>(RunAsync());

        thrown.ShouldBeSameAs(failure);
        _sessions.Disposed.ShouldBe(1);
    }

    [Test]
    public async Task UnreadableFile_ShouldFailWithNeutralWords()
    {
        var path = Path.Combine(Path.GetTempPath(), $"scribeworks-test-{Guid.NewGuid():N}.txt");
        await File.WriteAllTextAsync(path, "this is not audio");
        try
        {
            var thrown = await Should.ThrowAsync<TranscriptionFailedException>(RunAsync(path: path));

            thrown.Reason.ToLowerInvariant().ShouldNotContain("speaker");
            thrown.Reason.ShouldNotBeEmpty();
            thrown.Retryable.ShouldBeFalse();
            _sessions.Disposed.ShouldBe(_sessions.Opened);
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Test]
    public async Task AudioWithAMissingStretch_ShouldStillBeTranscribedToTheEndWithTheRightTimes()
    {
        // The stretch from 40 s to 50 s is gone, so the second window comes back ten seconds short.
        var path = await _audio.WithoutAsync(40, 50);
        try
        {
            var transcript = await RunAsync(path: path);

            // The first burst after the hole may start early: the cutter takes the hiss for speech until it has heard some of it.
            transcript.Lines.ShouldContain(l => l.StartMs <= 68_600 && l.EndMs >= 72_000);
            var later = transcript.Lines.Where(l => l.StartMs > 73_000).ToList();
            var bursts = Enumerable.Range(0, _audio.BurstCount).Select(_audio.Burst).Where(b => b.Start > 73_000).ToList();
            later.Count.ShouldBe(bursts.Count);
            for (var n = 0; n < later.Count; n++)
            {
                later[n].StartMs.ShouldBeInRange(bursts[n].Start - 600, bursts[n].Start + 600, $"line {n} after the hole");
            }
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Test]
    public async Task Run_ShouldGiveEachPhraseTheCodesInForceAtItsStart()
    {
        var spans = new List<LanguageSpanInput> { new(0, ["en"]), new(90_000, ["th", "en"]) };

        await RunAsync(spans: spans);

        var calls = _speech.Calls;
        calls.Count.ShouldBe(_audio.BurstCount);
        for (var n = 0; n < calls.Count; n++)
        {
            var expected = _audio.Burst(n).Start > 90_000 ? new[] { "th", "en" } : ["en"];
            calls[n].LanguageCodes.ShouldBe(expected, $"phrase {n}");
        }

        _sessions.Opened.ShouldBe(1, "one session serves every language");
    }

    [Test]
    public async Task Run_ShouldTakeTheMainLanguageFromTheMostSpeech()
    {
        // Neither the first nor the last language heard, and not one the phone named.
        _speech.ScriptLanguage("en", "th", "th", "th", "de");
        _speech.Script(Enumerable.Range(0, _audio.BurstCount).Select(n => n < 5 ? $"phrase {n}" : "").ToArray());

        var transcript = await RunAsync(spans: [new LanguageSpanInput(0, ["en"])]);

        transcript.Lines.Select(l => l.Language).ShouldBe(["en", "th", "th", "th", "de"]);
        transcript.Language.ShouldBe("th");
    }

    [Test]
    public async Task NoSpeech_ShouldTakeTheFirstExpectedLanguage()
    {
        _speech.Script();
        _speech.ScriptLanguage((string?)null);

        var transcript = await RunAsync(spans: [new LanguageSpanInput(0, ["de", "en"])]);

        transcript.Language.ShouldBe("de");
    }

    private Task<FileTranscript> RunAsync(CancellationToken cancellationToken = default, string? path = null, IReadOnlyList<LanguageSpanInput>? spans = null)
    {
        var run = new FileTranscription(_sessions, new PhraseSegmenters(), new PhraseRules(), new AfterDecodes(), TimeProvider.System);
        return run.RunAsync(path ?? _audio.Path, MODEL, spans, _progress, cancellationToken);
    }

    private class ProgressLog : List<int>, IProgress<int>
    {
        public virtual void Report(int value) => Add(value);
    }

    // Cancels the run once half the audio is done.
    private sealed class CancelAtHalf(CancellationTokenSource cancel) : ProgressLog
    {
        public override void Report(int value)
        {
            base.Report(value);
            if (value >= 50)
            {
                cancel.Cancel();
            }
        }
    }
}
