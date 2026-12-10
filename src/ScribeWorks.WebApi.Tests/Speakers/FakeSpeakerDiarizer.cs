using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers;

// The diarizer at the boundary: scripted turns, a scripted failure, and a gate that holds a run until the test lets it go.
public sealed class FakeSpeakerDiarizer : ISpeakerDiarizer
{
    private readonly object _lock = new();
    private readonly List<DiarizeCall> _calls = [];
    private IReadOnlyList<SpeakerTurn> _turns = [];
    private IReadOnlyList<int> _progress = [];
    private IReadOnlyDictionary<int, ClusterVoice> _voices = new Dictionary<int, ClusterVoice>();
    private string? _failure;
    private TaskCompletionSource? _gate;
    private TaskCompletionSource _reachedGate = NewSignal();

    public string EngineLabel => "fake-diarizer";

    // Every run so far, in order.
    public IReadOnlyList<DiarizeCall> Calls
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

    // The turns the next runs return. Clears a scripted failure.
    public void Script(params SpeakerTurn[] turns)
    {
        lock (_lock)
        {
            _turns = turns;
            _failure = null;
        }
    }

    // The voices the next runs return for the cluster numbers of their turns, only when the run asked for voices. Clearing them: call it with none.
    public void ScriptVoices(params (int Cluster, ClusterVoice Voice)[] voices)
    {
        lock (_lock)
        {
            _voices = voices.ToDictionary(v => v.Cluster, v => v.Voice);
        }
    }

    // The next runs throw DiarizationException with this message.
    public void ScriptFailure(string userMessage)
    {
        lock (_lock)
        {
            _failure = userMessage;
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

    public async Task<Diarization> DiarizeAsync(string audioPath, int? expectedSpeakers, bool wantVoices, IProgress<int> progress, CancellationToken cancellationToken)
    {
        IReadOnlyList<SpeakerTurn> turns;
        IReadOnlyList<int> steps;
        IReadOnlyDictionary<int, ClusterVoice> voices;
        string? failure;
        TaskCompletionSource? gate;
        TaskCompletionSource reached;
        lock (_lock)
        {
            _calls.Add(new DiarizeCall(audioPath, expectedSpeakers, wantVoices));
            (turns, steps, failure, gate, reached) = (_turns, _progress, _failure, _gate, _reachedGate);
            voices = wantVoices ? _voices : new Dictionary<int, ClusterVoice>();
        }

        foreach (var step in steps)
        {
            progress.Report(step);
        }

        if (gate != null)
        {
            reached.TrySetResult();
            await using var registration = cancellationToken.Register(() => gate.TrySetCanceled(cancellationToken));
            await gate.Task;
        }

        return failure != null ? throw new DiarizationException(failure) : new Diarization(turns, voices);
    }

    private static TaskCompletionSource NewSignal() => new(TaskCreationOptions.RunContinuationsAsynchronously);
}
