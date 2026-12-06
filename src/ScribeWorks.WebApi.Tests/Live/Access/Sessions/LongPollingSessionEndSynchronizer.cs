namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Orders a long-polling session end in SessionEndTests: skip SignalR's pre-handshake GET, then end the armed session only
// after the post-handshake poll has started (v1 connection token in id).
public sealed class LongPollingSessionEndSynchronizer
{
    private const int InitialPollGetsToSkip = 1;

    private TaskCompletionSource? _postHandshakePoll;

    private int _initPollsRemaining = InitialPollGetsToSkip;

    public void Arm()
    {
        _postHandshakePoll = new(TaskCreationOptions.RunContinuationsAsynchronously);
        Interlocked.Exchange(ref _initPollsRemaining, InitialPollGetsToSkip);
    }

    public bool IsArmed => _postHandshakePoll != null;

    public bool ShouldSkipAsInitialPoll() => Interlocked.Decrement(ref _initPollsRemaining) >= 0;

    public void PostHandshakePollSeen() => _postHandshakePoll?.TrySetResult();

    public Task WaitForPostHandshakePollAsync() => _postHandshakePoll!.Task;
}