using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;
using ScribeWorks.WebApi.Features.Live;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Observes LiveHub connect, server abort, and disconnect for session-end tests.
public sealed class LiveHubSessionTestFilter(LongPollingSessionEndSynchronizer? sessionEndSync = null) : IHubFilter
{
    private static readonly TimeSpan DefaultWait = TimeSpan.FromSeconds(10);

    private readonly ConcurrentDictionary<string, ConnectionObservation> _observations = new();

    private TaskCompletionSource<string> _firstConnectionId = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public void Reset()
    {
        _observations.Clear();
        _firstConnectionId = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    public Task<string> WaitForConnectionIdAsync(TimeSpan? timeout = null, string? timeoutMessage = null)
        => TaskTimeout.AwaitAsync(
            _firstConnectionId.Task,
            timeout ?? DefaultWait,
            timeoutMessage ?? "LiveHub.OnConnectedAsync never started for the test connection");

    public Task<ConnectionObservationResult> WaitForObservationAsync(string connectionId, TimeSpan? timeout = null, string? timeoutMessage = null)
        => TaskTimeout.AwaitAsync(
            Observation(connectionId).WhenCompleted(),
            timeout ?? DefaultWait,
            timeoutMessage ?? "the server never finished aborting or disconnecting the test connection");

    public Task WaitForServerAbortAsync(string connectionId, TimeSpan? timeout = null, string? timeoutMessage = null)
        => TaskTimeout.AwaitAsync(
            Observation(connectionId).WhenServerAbortFinished(),
            timeout ?? DefaultWait,
            timeoutMessage ?? "the server never aborted the connection after session end");

    public Task WaitForOnConnectedReturnedAsync(string connectionId, TimeSpan? timeout = null, string? timeoutMessage = null)
        => TaskTimeout.AwaitAsync(
            Observation(connectionId).WhenOnConnectedReturned(),
            timeout ?? DefaultWait,
            timeoutMessage ?? "LiveHub.OnConnectedAsync never returned for the test connection");

    private ConnectionObservation Observation(string connectionId)
        => _observations.GetOrAdd(connectionId, static _ => new ConnectionObservation());

    public async Task OnConnectedAsync(HubLifetimeContext context, Func<HubLifetimeContext, Task> next)
    {
        if (context.Hub is not LiveHub)
        {
            await next(context);
            return;
        }
        if (sessionEndSync is { } sync)
        {
            if (sync.IsAwaitingFlushPollComplete())
            {
                await sync.WaitForFlushPollCompleteAsync(
                    DefaultWait,
                    "the in-flight long-polling poll required before session recheck never completed");
            }
            else if (sync.RequiresPassthroughHubLongPollGetsBeforeHold())
            {
                await sync.WaitForHoldTakingActivatedAsync(
                    DefaultWait,
                    "the first post-handshake transport poll was never armed for hold before session recheck");
            }
        }
        var connectionId = context.Context.ConnectionId;
        _firstConnectionId.TrySetResult(connectionId);
        var observation = Observation(connectionId);
        context.Context.ConnectionAborted.Register(observation.MarkAborted);
        try
        {
            await next(context);
            observation.MarkOnConnectedReturned();
        }
        catch (Exception ex)
        {
            observation.MarkOnConnectedThrew(ex);
            throw;
        }
    }

    public async Task OnDisconnectedAsync(
        HubLifetimeContext context,
        Exception? exception,
        Func<HubLifetimeContext, Exception?, Task> next)
    {
        if (context.Hub is LiveHub)
        {
            Observation(context.Context.ConnectionId).MarkDisconnected(exception);
        }
        await next(context, exception);
    }

    public sealed class ConnectionObservationResult
    {
        public bool OnConnectedThrew { get; init; }

        public bool ServerAborted { get; init; }

        public bool Disconnected { get; init; }

        public Exception? OnConnectedException { get; init; }
    }

    private sealed class ConnectionObservation
    {
        private readonly TaskCompletionSource<ConnectionObservationResult> _completed = new(TaskCreationOptions.RunContinuationsAsynchronously);

        private readonly TaskCompletionSource _serverAbortFinished = new(TaskCreationOptions.RunContinuationsAsynchronously);

        private readonly TaskCompletionSource _onConnectedReturned = new(TaskCreationOptions.RunContinuationsAsynchronously);

        private int _returnedWithoutThrow;

        private int _aborted;

        private int _disconnected;

        public Task<ConnectionObservationResult> WhenCompleted()
            => _completed.Task;

        public Task WhenServerAbortFinished()
            => _serverAbortFinished.Task;

        public Task WhenOnConnectedReturned()
            => _onConnectedReturned.Task;

        public void MarkOnConnectedReturned()
        {
            Interlocked.Exchange(ref _returnedWithoutThrow, 1);
            _onConnectedReturned.TrySetResult();
            PublishIfReady();
        }

        public void MarkOnConnectedThrew(Exception exception)
            => _completed.TrySetResult(new ConnectionObservationResult { OnConnectedThrew = true, OnConnectedException = exception });

        public void MarkAborted()
        {
            Interlocked.Exchange(ref _aborted, 1);
            _serverAbortFinished.TrySetResult();
            PublishIfReady();
        }

        public void MarkDisconnected(Exception? exception)
        {
            Interlocked.Exchange(ref _disconnected, 1);
            _serverAbortFinished.TrySetResult();
            if (exception != null)
            {
                _completed.TrySetResult(new ConnectionObservationResult
                {
                    OnConnectedThrew = true,
                    OnConnectedException = exception,
                    Disconnected = true,
                });
                return;
            }
            PublishIfReady();
        }

        private void PublishIfReady()
        {
            if (_returnedWithoutThrow == 0)
            {
                return;
            }
            if (_aborted == 0 && _disconnected == 0)
            {
                return;
            }
            _completed.TrySetResult(new ConnectionObservationResult
            {
                ServerAborted = _aborted == 1,
                Disconnected = _disconnected == 1,
            });
        }
    }
}
