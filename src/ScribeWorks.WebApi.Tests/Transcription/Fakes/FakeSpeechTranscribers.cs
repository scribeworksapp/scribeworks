using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Transcription;
using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Tests.Transcription.Fakes;

// The speech models at the boundary: scripted text per phrase, a gate that holds a phrase until the test lets it go, and scripted
// failures. One script serves every session, so the Nth phrase of the host gets the Nth text; Reset starts it again.
public sealed class FakeSpeechTranscribers : ISpeechTranscribers
{
    private readonly object _lock = new();
    private readonly List<SpeechModelRef> _opened = [];
    private readonly List<PhraseCall> _calls = [];
    private IReadOnlyList<string> _texts = [];
    private IReadOnlyList<string?> _languages = ["en"];
    private TranscriptionFailedException? _failure;
    private string? _unavailable;
    private TaskCompletionSource? _gate;
    private TaskCompletionSource _reachedGate = NewSignal();

    // Every model opened so far, in order.
    public IReadOnlyList<SpeechModelRef> Opened
    {
        get
        {
            lock (_lock)
            {
                return [.. _opened];
            }
        }
    }

    // Every phrase given to a session so far, in order.
    public IReadOnlyList<PhraseCall> Calls
    {
        get
        {
            lock (_lock)
            {
                return [.. _calls];
            }
        }
    }

    // A phrase reaching a held gate completes this task.
    public Task WhenHeld
    {
        get
        {
            lock (_lock)
            {
                return _reachedGate.Task;
            }
        }
    }

    // The text of each phrase, in order. A phrase after the script gets "phrase N". Clears scripted failures.
    public void Script(params string[] texts)
    {
        lock (_lock)
        {
            _texts = texts;
            _failure = null;
            _unavailable = null;
        }
    }

    // The language each phrase reports, in order; the last one goes on for the phrases after it.
    public void ScriptLanguage(params string?[] languages)
    {
        lock (_lock)
        {
            _languages = languages;
        }
    }

    // The next phrases throw this.
    public void ScriptFailure(TranscriptionFailedException failure)
    {
        lock (_lock)
        {
            _failure = failure;
        }
    }

    // The next opens throw SpeechModelUnavailableException with this message.
    public void ScriptUnavailable(string message)
    {
        lock (_lock)
        {
            _unavailable = message;
        }
    }

    // Phrases stop at the gate until Release.
    public void Hold()
    {
        lock (_lock)
        {
            _gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            _reachedGate = NewSignal();
        }
    }

    public void Release()
    {
        lock (_lock)
        {
            _gate?.TrySetResult();
            _gate = null;
        }
    }

    // Back to no calls, no script, no failure and a released gate.
    public void Reset()
    {
        Release();
        lock (_lock)
        {
            _opened.Clear();
            _calls.Clear();
            _texts = [];
            _languages = ["en"];
            _failure = null;
            _unavailable = null;
        }
    }

    public Task<ISpeechSession> OpenAsync(SpeechModelRef model, CancellationToken cancellationToken)
    {
        lock (_lock)
        {
            if (_unavailable != null)
            {
                throw new SpeechModelUnavailableException(_unavailable);
            }

            _opened.Add(model);
        }

        return Task.FromResult<ISpeechSession>(new Session(this, model));
    }

    private async Task<PhraseText> TranscribeAsync(SpeechModelRef model, float[] samples, IReadOnlyList<string> languageCodes, CancellationToken cancellationToken)
    {
        TranscriptionFailedException? failure;
        TaskCompletionSource? gate;
        TaskCompletionSource reached;
        string text;
        string? language;
        lock (_lock)
        {
            var index = _calls.Count;
            _calls.Add(new PhraseCall(model, samples.Length, languageCodes));
            (failure, gate, reached, language) = (_failure, _gate, _reachedGate, _languages[Math.Min(index, _languages.Count - 1)]);
            text = index < _texts.Count ? _texts[index] : $"phrase {index}";
        }

        if (gate != null)
        {
            reached.TrySetResult();
            await using var registration = cancellationToken.Register(() => gate.TrySetCanceled(cancellationToken));
            await gate.Task;
        }

        return failure != null ? throw failure : new PhraseText(text, language);
    }

    private static TaskCompletionSource NewSignal() => new(TaskCreationOptions.RunContinuationsAsynchronously);

    // A phrase given to a session.
    public sealed record PhraseCall(SpeechModelRef Model, int SampleCount, IReadOnlyList<string> LanguageCodes);

    private sealed class Session(FakeSpeechTranscribers owner, SpeechModelRef model) : ISpeechSession
    {
        private long _audioMs;

        public string EngineLabel => model.IsCloud ? "fake-cloud" : "fake-local";

        public SpeechUsage Usage => new(Interlocked.Read(ref _audioMs), model.IsCloud ? 0m : null, model.IsCloud ? CostSource.Reported : CostSource.Free);

        public async Task<PhraseText> TranscribeAsync(float[] samples16k, IReadOnlyList<string> languageCodes, CancellationToken cancellationToken)
        {
            var text = await owner.TranscribeAsync(model, samples16k, languageCodes, cancellationToken);
            Interlocked.Add(ref _audioMs, samples16k.Length / 16);
            return text;
        }

        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }
}
