using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using ScribeWorks.WebApi.Features.Live;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// A phone's connection to /hubs/live that, unlike HubReceiver, sends nothing once started, for a connection the server aborts
// inside OnConnectedAsync: HubReceiver's groups-joined probe would fail on it. The handshake completes before OnConnectedAsync
// runs, so StartAsync succeeds and the abort shows up as the connection closing. The device secret rides as an Authorization
// bearer header on the negotiate request, the transport's requests and the WebSocket upgrade.
public sealed class UnprobedConnection : IAsyncDisposable
{
    private static readonly TimeSpan WAIT = TimeSpan.FromSeconds(10);

    private readonly HubConnection _connection;

    private readonly TaskCompletionSource<Exception?> _closed = new(TaskCreationOptions.RunContinuationsAsynchronously);

    private readonly LongPollingSessionEndSynchronizer? _longPollingSync;

    private UnprobedConnection(HubConnection connection, LongPollingSessionEndSynchronizer? longPollingSync)
    {
        _connection = connection;
        _longPollingSync = longPollingSync;
        _connection.Closed += error =>
        {
            _closed.TrySetResult(error);
            return Task.CompletedTask;
        };
    }

    public static UnprobedConnection Create(
        WebApplicationFactory<ApiMarker> factory,
        string secret,
        HttpTransportType transport,
        LongPollingSessionEndSynchronizer? longPollingSync = null)
    {
        var server = factory.Server;
        var authorization = $"Bearer {secret}";
        HubHttpCapture? httpCapture = longPollingSync != null ? new(longPollingSync) : null;
        var connection = new HubConnectionBuilder()
            .WithUrl(new Uri(server.BaseAddress, LiveHub.PATH), options =>
            {
                options.Transports = transport;
                options.Headers["Authorization"] = authorization;
                options.HttpMessageHandlerFactory = _ =>
                {
                    var inner = server.CreateHandler();
                    if (httpCapture != null)
                    {
                        httpCapture.InnerHandler = inner;
                        return httpCapture;
                    }
                    return inner;
                };
                options.WebSocketFactory = async (context, cancellationToken) =>
                {
                    var client = server.CreateWebSocketClient();
                    client.ConfigureRequest = request => request.Headers["Authorization"] = authorization;
                    return await client.ConnectAsync(context.Uri, cancellationToken);
                };
            })
            .Build();
        return new UnprobedConnection(connection, longPollingSync);
    }

    public Task StartAsync() => _connection.StartAsync();

    // The error the connection closed with (null for a close without one), waiting up to 10 s for the server to close it.
    public async Task<Exception?> ClosedAsync()
    {
        using var timeout = new CancellationTokenSource();
        if (await Task.WhenAny(_closed.Task, Task.Delay(WAIT, timeout.Token)) != _closed.Task)
        {
            throw new TimeoutException($"The server did not close the connection within {WAIT.TotalSeconds} s");
        }
        await timeout.CancelAsync();
        return await _closed.Task;
    }

    public async ValueTask DisposeAsync()
    {
        _longPollingSync?.ReleaseHeldPollIfAny();
        await _connection.DisposeAsync();
    }
}
