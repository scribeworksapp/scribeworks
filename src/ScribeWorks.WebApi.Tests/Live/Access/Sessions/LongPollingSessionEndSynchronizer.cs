using System.Net;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Holds the next long-polling GET after the test client has started, only after StartAsync, until the test releases it.
// Authentication and SignalR do not run for that request while it is held.
public sealed class LongPollingSessionEndSynchronizer
{
    private TaskCompletionSource _pollHeld = new(TaskCreationOptions.RunContinuationsAsynchronously);

    private TaskCompletionSource _releaseHeldPoll = new(TaskCreationOptions.RunContinuationsAsynchronously);

    private int _holdingEnabled;

    private int _holdArmed;

    private int _captureHeldPollResponse;

    private int _holdSlotTaken;

    private int _takingHolds;

    private int _awaitingFlushPollComplete;

    private int _flushMessageSent;

    private TaskCompletionSource _flushPollCompleted = new(TaskCreationOptions.RunContinuationsAsynchronously);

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
    }

    public void BeginAwaitingFlushPollComplete()
    {
        _flushPollCompleted = new(TaskCreationOptions.RunContinuationsAsynchronously);
        Interlocked.Exchange(ref _awaitingFlushPollComplete, 1);
    }

    public bool IsAwaitingFlushPollComplete() => Volatile.Read(ref _awaitingFlushPollComplete) == 1;

    public void MarkFlushMessageSent() => Interlocked.Exchange(ref _flushMessageSent, 1);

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
    }

    public Task WaitForFlushPollCompleteAsync(TimeSpan timeout)
        => TaskTimeout.AwaitAsync(_flushPollCompleted.Task, timeout);

    public void ActivateHoldTaking()
    {
        _pollHeld = new(TaskCreationOptions.RunContinuationsAsynchronously);
        Interlocked.Exchange(ref _holdSlotTaken, 0);
        Interlocked.Exchange(ref _takingHolds, 1);
    }

    public bool IsHoldTakingActive() => Volatile.Read(ref _takingHolds) == 1;

    public bool ShouldGateSessionRecheck()
        => Volatile.Read(ref _holdArmed) == 1 && Volatile.Read(ref _holdingEnabled) == 1;

    public void ActivateHoldTakingIfNeeded()
    {
        if (!IsHoldTakingActive())
        {
            ActivateHoldTaking();
        }
    }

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
        => TaskTimeout.AwaitAsync(_pollHeld.Task, timeout);

    public void ReleaseHeldPoll() => _releaseHeldPoll.TrySetResult();

    public void ReleaseHeldPollIfAny() => ReleaseHeldPoll();

    public async Task HoldUntilReleaseAsync(CancellationToken cancellationToken)
    {
        _pollHeld.TrySetResult();
        await TaskTimeout.AwaitAsync(_releaseHeldPoll.Task, TimeSpan.FromSeconds(10), cancellationToken);
    }

    public void BeginCapturingHeldPollResponse() => Interlocked.Exchange(ref _captureHeldPollResponse, 1);

    public void EndCapturingHeldPollResponse() => Interlocked.Exchange(ref _captureHeldPollResponse, 0);

    private void ResetSignals()
    {
        _pollHeld = new(TaskCreationOptions.RunContinuationsAsynchronously);
        _releaseHeldPoll = new(TaskCreationOptions.RunContinuationsAsynchronously);
        _flushPollCompleted = new(TaskCreationOptions.RunContinuationsAsynchronously);
        Interlocked.Exchange(ref _captureHeldPollResponse, 0);
        Interlocked.Exchange(ref _holdSlotTaken, 0);
        Interlocked.Exchange(ref _takingHolds, 0);
        Interlocked.Exchange(ref _awaitingFlushPollComplete, 0);
        Interlocked.Exchange(ref _flushMessageSent, 0);
    }
}
