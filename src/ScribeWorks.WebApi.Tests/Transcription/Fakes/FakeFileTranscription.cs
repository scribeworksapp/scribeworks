using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Transcription;
using ScribeWorks.WebApi.Features.Transcription.Cutting;
using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Features.Transcription.Run;
using ScribeWorks.WebApi.Features.Ai.Data;

namespace ScribeWorks.WebApi.Tests.Transcription.Fakes;

// Transcribing one file at the boundary: scripted lines, scripted progress, a scripted failure and a gate that holds a run until the
// test lets it go. The default result is one line of ten seconds.
public sealed class FakeFileTranscription : IFileTranscription
{
    private readonly object _lock = new();
    private readonly List<FileCall> _calls = [];
    private FileTranscript _result = Default();
    private IReadOnlyList<int> _progress = [];
    private Exception? _failure;
    private int _cancelled;
    private TaskCompletionSource? _gate;
    private TaskCompletionSource _reachedGate = NewSignal();

    // Every run so far, in order.
    public IReadOnlyList<FileCall> Calls
    {
        get
        {
            lock (_lock)
            {
                return [.. _calls];
            }
        }
    }

    // A run reaching a held gate completes this task.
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

    // How many held runs were stopped through their cancellation token.
    public int Cancelled => Volatile.Read(ref _cancelled);

    // What the next runs return. Clears a scripted failure.
    public void Script(FileTranscript result)
    {
        lock (_lock)
        {
            _result = result;
            _failure = null;
        }
    }

    // The progress values each run reports before it finishes.
    public void ScriptProgress(params int[] steps)
    {
        lock (_lock)
        {
            _progress = steps;
        }
    }

    // The next runs throw this: a TranscriptionFailedException or a SpeechModelUnavailableException.
    public void ScriptFailure(Exception failure)
    {
        lock (_lock)
        {
            _failure = failure;
        }
    }

    // Runs stop at the gate, after reporting their progress, until Release.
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

    public void Reset()
    {
        Release();
        lock (_lock)
        {
            _calls.Clear();
            _result = Default();
            _progress = [];
            _failure = null;
            Interlocked.Exchange(ref _cancelled, 0);
        }
    }

    public async Task<FileTranscript> RunAsync(string audioPath, SpeechModelRef model, IReadOnlyList<LanguageSpanInput>? languages, IProgress<int> progress, CancellationToken cancellationToken)
    {
        FileTranscript result;
        IReadOnlyList<int> steps;
        Exception? failure;
        TaskCompletionSource? gate;
        TaskCompletionSource reached;
        lock (_lock)
        {
            _calls.Add(new FileCall(audioPath, model, languages));
            (result, steps, failure, gate, reached) = (_result, _progress, _failure, _gate, _reachedGate);
        }

        foreach (var step in steps)
        {
            progress.Report(step);
        }

        if (gate != null)
        {
            reached.TrySetResult();
            // A cancelled run stops on its own; the gate stays shut for the next one.
            var stopped = NewSignal();
            await using var registration = cancellationToken.Register(() => stopped.TrySetResult());
            await Task.WhenAny(gate.Task, stopped.Task);
            if (cancellationToken.IsCancellationRequested)
            {
                Interlocked.Increment(ref _cancelled);
                cancellationToken.ThrowIfCancellationRequested();
            }
        }

        return failure != null ? throw failure : result;
    }

    private static FileTranscript Default()
        => new([new SegmentLine(0, 10_000, "fake transcript", "en")], "en", "fake-local", new SpeechUsage(10_000, null, CostSource.Free), 1_000);

    private static TaskCompletionSource NewSignal() => new(TaskCreationOptions.RunContinuationsAsynchronously);

    // A run given to the fake.
    public sealed record FileCall(string AudioPath, SpeechModelRef Model, IReadOnlyList<LanguageSpanInput>? Languages);
}
