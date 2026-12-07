using System.Net;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Holds the next long-polling GET after the test arms it, until the test releases it.
// Authentication and SignalR do not run for that request while it is held.
public sealed class LongPollingSessionEndSynchronizer
{
    private TaskCompletionSource _pollHeld = new(TaskCreationOptions.RunContinuationsAsynchronously);

    private TaskCompletionSource _releaseHeldPoll = new(TaskCreationOptions.RunContinuationsAsynchronously);

    private TaskCompletionSource _holdTakingActivated = new(TaskCreationOptions.RunContinuationsAsynchronously);

    private int _holdingEnabled;

    private int _holdArmed;

    private int _captureHeldPollResponse;

    private int _holdSlotTaken;

    private int _takingHolds;

    private int _awaitingFlushPollComplete;

    private int _flushMessageSent;

    private TaskCompletionSource _flushPollCompleted = new(TaskCreationOptions.RunContinuationsAsynchronously);

    private int _passthroughHubLongPollGetsBeforeHold;

    private int _passthroughHubLongPollGetsSeen;

    public HttpStatusCode? HeldPollStatusCode { get; private set; }

    public string? HeldPollError { get; private set; }

    public void ArmHoldPollsAfterClientStarted()
    {
        ResetSignals();
        Interlocked.Exchange(ref _holdArmed, 1);
    }

    public void Disarm()
    {
        Interlocked.Exchange(ref _holdArmed, 0);
        Interlocked.Exchange(ref _holdingEnabled, 0);
        Interlocked.Exchange(ref _takingHolds, 0);
        Interlocked.Exchange(ref _awaitingFlushPollComplete, 0);
        Interlocked.Exchange(ref _flushMessageSent, 0);
        Interlocked.Exchange(ref _passthroughHubLongPollGetsBeforeHold, 0);
        Interlocked.Exchange(ref _passthroughHubLongPollGetsSeen, 0);
        ReleaseHeldPollIfAny();
        ResetSignals();
        HeldPollStatusCode = null;
        HeldPollError = null;
    }

    public void EnableHoldingAfterStart()
    {
        _pollHeld = new(TaskCreationOptions.RunContinuationsAsynchronously);
        Interlocked.Exchange(ref _holdSlotTaken, 0);
        Interlocked.Exchange(ref _takingHolds, 0);
        Interlocked.Exchange(ref _holdingEnabled, 1);
        _holdTakingActivated = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    public void RequirePassthroughHubLongPollGetsBeforeHold(int count)
    {
        Interlocked.Exchange(ref _passthroughHubLongPollGetsSeen, 0);
        Interlocked.Exchange(ref _passthroughHubLongPollGetsBeforeHold, count);
        _holdTakingActivated = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    public bool RequiresPassthroughHubLongPollGetsBeforeHold()
        => Volatile.Read(ref _passthroughHubLongPollGetsBeforeHold) > 0;

    public void BeginAwaitingFlushPollComplete()
    {
        _flushPollCompleted = new(TaskCreationOptions.RunContinuationsAsynchronously);
        Interlocked.Exchange(ref _awaitingFlushPollComplete, 1);
    }

    public bool IsAwaitingFlushPollComplete() => Volatile.Read(ref _awaitingFlushPollComplete) == 1;

    public void MarkFlushMessageSent() => Interlocked.Exchange(ref _flushMessageSent, 1);

    public void EnsureHoldTakingActiveForZeroPassthroughRequirement()
    {
        if (Volatile.Read(ref _passthroughHubLongPollGetsBeforeHold) != 0
            || Volatile.Read(ref _holdArmed) == 0
            || Volatile.Read(ref _holdingEnabled) == 0
            || IsHoldTakingActive()
            || IsAwaitingFlushPollComplete())
        {
            return;
        }
        ActivateHoldTaking();
        _holdTakingActivated.TrySetResult();
    }

    public void MaybeCompletePassthroughHubLongPollGet()
    {
        var required = Volatile.Read(ref _passthroughHubLongPollGetsBeforeHold);
        if (required == 0
            || Volatile.Read(ref _holdArmed) == 0
            || Volatile.Read(ref _holdingEnabled) == 0
            || IsHoldTakingActive())
        {
            return;
        }
        if (Interlocked.Increment(ref _passthroughHubLongPollGetsSeen) < required)
        {
            return;
        }
        ActivateHoldTaking();
        _holdTakingActivated.TrySetResult();
    }

    public void MaybeCompleteFlushAfterPassthroughPoll()
    {
        if (Volatile.Read(ref _flushMessageSent) == 0
            || Volatile.Read(ref _awaitingFlushPollComplete) == 0
            || Volatile.Read(ref _holdArmed) == 0
            || Volatile.Read(ref _holdingEnabled) == 0
            || Volatile.Read(ref _takingHolds) == 1)
        {
            return;
        }
        if (Interlocked.Exchange(ref _awaitingFlushPollComplete, 0) == 0)
        {
            return;
        }
        ActivateHoldTaking();
        _flushPollCompleted.TrySetResult();
        _holdTakingActivated.TrySetResult();
    }

    public Task WaitForFlushPollCompleteAsync(TimeSpan timeout)
        => WaitForFlushPollCompleteAsync(timeout, "the in-flight long-polling poll required before session recheck never completed");

    public Task WaitForFlushPollCompleteAsync(TimeSpan timeout, string timeoutMessage)
        => TaskTimeout.AwaitAsync(_flushPollCompleted.Task, timeout, timeoutMessage);

    public Task WaitForHoldTakingActivatedAsync(TimeSpan timeout, string timeoutMessage)
        => TaskTimeout.AwaitAsync(_holdTakingActivated.Task, timeout, timeoutMessage);

    public void ActivateHoldTaking()
    {
        _pollHeld = new(TaskCreationOptions.RunContinuationsAsynchronously);
        Interlocked.Exchange(ref _holdSlotTaken, 0);
        Interlocked.Exchange(ref _takingHolds, 1);
    }

    public bool IsHoldTakingActive() => Volatile.Read(ref _takingHolds) == 1;

    public bool ShouldGateSessionRecheck()
        => Volatile.Read(ref _holdArmed) == 1 && Volatile.Read(ref _holdingEnabled) == 1;

    public bool TryTakeHoldSlot()
        => Volatile.Read(ref _holdArmed) == 1
            && Volatile.Read(ref _holdingEnabled) == 1
            && Volatile.Read(ref _takingHolds) == 1
            && Interlocked.CompareExchange(ref _holdSlotTaken, 1, 0) == 0;

    public bool AwaitingHeldPollResponseCapture => Volatile.Read(ref _captureHeldPollResponse) == 1;

    public void RecordHeldPollResponse(HttpStatusCode statusCode, string? error)
    {
        HeldPollStatusCode = statusCode;
        HeldPollError = error;
    }

    public Task WaitForPollHeldAsync(TimeSpan timeout)
        => WaitForPollHeldAsync(timeout, "the post-handshake transport poll was not held before the hub session recheck");

    public Task WaitForPollHeldAsync(TimeSpan timeout, string timeoutMessage)
        => TaskTimeout.AwaitAsync(_pollHeld.Task, timeout, timeoutMessage);

    public void ReleaseHeldPoll() => _releaseHeldPoll.TrySetResult();

    public void ReleaseHeldPollIfAny() => ReleaseHeldPoll();

    public async Task HoldUntilReleaseAsync(CancellationToken cancellationToken)
    {
        _pollHeld.TrySetResult();
        await TaskTimeout.AwaitAsync(
            _releaseHeldPoll.Task,
            TimeSpan.FromSeconds(10),
            "the held post-handshake transport poll was not released",
            cancellationToken);
    }

    public void BeginCapturingHeldPollResponse() => Interlocked.Exchange(ref _captureHeldPollResponse, 1);

    public void EndCapturingHeldPollResponse() => Interlocked.Exchange(ref _captureHeldPollResponse, 0);

    private void ResetSignals()
    {
        _pollHeld = new(TaskCreationOptions.RunContinuationsAsynchronously);
        _releaseHeldPoll = new(TaskCreationOptions.RunContinuationsAsynchronously);
        _flushPollCompleted = new(TaskCreationOptions.RunContinuationsAsynchronously);
        _holdTakingActivated = new(TaskCreationOptions.RunContinuationsAsynchronously);
        Interlocked.Exchange(ref _captureHeldPollResponse, 0);
        Interlocked.Exchange(ref _holdSlotTaken, 0);
        Interlocked.Exchange(ref _takingHolds, 0);
        Interlocked.Exchange(ref _awaitingFlushPollComplete, 0);
        Interlocked.Exchange(ref _flushMessageSent, 0);
        Interlocked.Exchange(ref _passthroughHubLongPollGetsSeen, 0);
    }
}
