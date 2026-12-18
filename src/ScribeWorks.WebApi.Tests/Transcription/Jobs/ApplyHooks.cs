using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Transcription.Jobs;

// What a test can do to the apply step the runner calls: refuse it as busy a number of times, and run something right after a
// successful apply (a takeover between the apply and the state write, say). It also keeps the requests it was given.
public sealed class ApplyHooks
{
    private readonly object _lock = new();
    private readonly List<ReplaceTranscriptRequest> _requests = [];
    private int _busy;
    private int _attempts;
    private Func<Recording, Task>? _afterApply;

    public int Attempts
    {
        get
        {
            lock (_lock)
            {
                return _attempts;
            }
        }
    }

    public IReadOnlyList<ReplaceTranscriptRequest> Requests
    {
        get
        {
            lock (_lock)
            {
                return [.. _requests];
            }
        }
    }

    // The next calls throw transcript_busy; int.MaxValue for ever.
    public void RefuseAsBusy(int times)
    {
        lock (_lock)
        {
            _busy = times;
        }
    }

    // Runs once, after the next apply that succeeds.
    public void AfterNextApply(Func<Recording, Task> action)
    {
        lock (_lock)
        {
            _afterApply = action;
        }
    }

    public void Reset()
    {
        lock (_lock)
        {
            _busy = 0;
            _attempts = 0;
            _afterApply = null;
            _requests.Clear();
        }
    }

    public bool TakeBusy()
    {
        lock (_lock)
        {
            _attempts++;
            if (_busy <= 0)
            {
                return false;
            }

            _busy--;
            return true;
        }
    }

    public void Keep(ReplaceTranscriptRequest request)
    {
        lock (_lock)
        {
            _requests.Add(request);
        }
    }

    public Func<Recording, Task>? TakeAfter()
    {
        lock (_lock)
        {
            var action = _afterApply;
            _afterApply = null;
            return action;
        }
    }
}

public sealed class HookedApply(ITranscriptApply real, ApplyHooks hooks) : ITranscriptApply
{
    public async Task ApplyAsync(Recording recording, ReplaceTranscriptRequest request, TranscriptionRunSource source, Guid? requestedBy)
    {
        if (hooks.TakeBusy())
        {
            throw new ConflictException(TranscriptApply.BUSY);
        }

        hooks.Keep(request);
        await real.ApplyAsync(recording, request, source, requestedBy);
        if (hooks.TakeAfter() is { } after)
        {
            await after(recording);
        }
    }
}
