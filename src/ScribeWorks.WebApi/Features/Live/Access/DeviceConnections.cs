using Agoda.IoC.Core;
using Microsoft.AspNetCore.SignalR;
using ScribeWorks.WebApi.Features.Live.Scale;

namespace ScribeWorks.WebApi.Features.Live.Access;

// The open LiveHub connections of each device session on this instance (contract L3). LiveHub adds a connection a device
// bearer opened and removes it when it closes; when IDeviceSessions.EndAsync ends a session it calls AbortSession, and every
// connection of that session is aborted at once. AbortSession never throws, so an end that committed is never reported as a
// failure because a socket would not close.
//
// Add, Remove and AbortSession change the map under one lock, so a Remove that empties a session's set can't drop a connection
// an Add has just put in it, and an end takes every connection added before it.
//
// A session can end after the hub authenticated a connection and before AddAsync registers it; AbortSession then finds
// nothing to abort. So AddAsync registers first and then re-reads the caller, and aborts the connection when it may no longer
// be connected. EndAsync commits the end before it calls AbortSession, so either AbortSession runs after the add and aborts
// the connection, or it ran before it and the re-read sees the committed end.
//
// With more than one instance, AbortSession also publishes the end (SessionEndPublisher), and every instance aborts its own
// connections of that session through AbortHere (SessionEndSubscriber). The same add-then-re-read covers a connection opening
// on another instance as the session ends.
[RegisterSingleton(Concrete = true)]
public sealed partial class DeviceConnections(
    IHubSessionCheck check,
    SessionEndPublisher ends,
    HubClosingConnections closing,
    ILogger<DeviceConnections> logger)
{
    private readonly Lock _lock = new();

    private readonly Dictionary<Guid, Dictionary<string, HubCallerContext>> _bySession = [];

    // Registers the connection, then re-reads its caller. False when it was aborted because the caller may no longer be
    // connected.
    public async Task<bool> AddAsync(Guid sessionId, HubCallerContext connection)
    {
        lock (_lock)
        {
            if (!_bySession.TryGetValue(sessionId, out var connections))
            {
                connections = [];
                _bySession[sessionId] = connections;
            }
            connections[connection.ConnectionId] = connection;
        }
        if (connection.User is { } caller && await check.AllowsAsync(caller))
        {
            return true;
        }
        Remove(sessionId, connection.ConnectionId);
        Abort(sessionId, connection);
        return false;
    }

    public void Remove(Guid sessionId, string connectionId)
    {
        lock (_lock)
        {
            if (_bySession.TryGetValue(sessionId, out var connections) && connections.Remove(connectionId) && connections.Count == 0)
            {
                _bySession.Remove(sessionId);
            }
        }
    }

    // Aborts the session's connections on this instance, then on every other one.
    public void AbortSession(Guid sessionId)
    {
        AbortHere(sessionId);
        ends.Publish(sessionId);
    }

    // Aborts the session's connections on this instance only.
    public void AbortHere(Guid sessionId)
    {
        List<HubCallerContext> ended;
        lock (_lock)
        {
            if (!_bySession.Remove(sessionId, out var connections))
            {
                return;
            }
            ended = [.. connections.Values];
        }
        foreach (var connection in ended)
        {
            Abort(sessionId, connection);
        }
    }

    private void Abort(Guid sessionId, HubCallerContext connection)
    {
        if (connection.User is { } caller)
        {
            closing.MarkClosing(connection.ConnectionId, caller);
        }
        try
        {
            connection.Abort();
        }
        catch (Exception e)
        {
            LogAbortFailed(e, sessionId);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Aborting a hub connection of device session {SessionId} failed")]
    private partial void LogAbortFailed(Exception exception, Guid sessionId);
}
