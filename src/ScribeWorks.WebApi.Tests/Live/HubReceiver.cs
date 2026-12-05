using System.Text.Json;
using System.Threading.Channels;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Tests.Auth;

namespace ScribeWorks.WebApi.Tests.Live;

// One real connection to /hubs/live on the test server, over the transport the options name, and the "liveEvent" frames it
// has received. A browser's connection carries its cookie on the negotiate request and on the WebSocket upgrade; this one
// carries the options' headers on both. With a custom WebSocketFactory the .NET client does not put an
// AccessTokenProvider's token on the upgrade, so an access token goes in the URL's query, as a phone's WebSocket sends it.
//
// "Receives nothing" is proved without waiting: send the event that must not arrive, then a marker to the same connection,
// and expect the marker as the first frame. Both go through the same hub in order.
public sealed class HubReceiver : IAsyncDisposable
{
    // Invoked once on start. The hub has no client-callable methods, so the server answers it with an error, but only after
    // the hub's OnConnectedAsync has finished (SignalR dispatches a connection's messages after it). Once it answers, the
    // connection is in its groups and every event sent from then on reaches it.
    private const string GROUPS_JOINED_PROBE = "groupsJoinedProbe";

    private static readonly TimeSpan WAIT = TimeSpan.FromSeconds(10);

    private readonly Channel<JsonElement> _events = Channel.CreateUnbounded<JsonElement>();

    private readonly TaskCompletionSource _closed = new(TaskCreationOptions.RunContinuationsAsynchronously);

    private HubReceiver(WebApplicationFactory<ApiMarker> factory, HubReceiverOptions receiverOptions)
    {
        var server = factory.Server;
        var headers = HeadersOf(receiverOptions);
        Url = UrlOf(server.BaseAddress, receiverOptions);
        Connection = new HubConnectionBuilder()
            .WithUrl(Url, options =>
            {
                options.Transports = receiverOptions.Transport;
                foreach (var (name, value) in headers)
                {
                    options.Headers[name] = value;
                }
                options.HttpMessageHandlerFactory = _ => server.CreateHandler();
                options.WebSocketFactory = async (context, cancellationToken) =>
                {
                    var client = server.CreateWebSocketClient();
                    client.ConfigureRequest = request =>
                    {
                        foreach (var (name, value) in headers)
                        {
                            request.Headers[name] = value;
                        }
                    };
                    return await client.ConnectAsync(context.Uri, cancellationToken);
                };
            })
            .Build();
        Connection.On<JsonElement>(LiveHub.EVENT_METHOD, e => _events.Writer.TryWrite(e));
        Connection.Closed += _ =>
        {
            _closed.TrySetResult();
            return Task.CompletedTask;
        };
    }

    public HubConnection Connection { get; }

    // The hub URL the connection starts on, with the access_token query when the options name one.
    public Uri Url { get; }

    // A connection as the person with this email (the test sign-in header), or signed out when email is null.
    public static Task<HubReceiver> StartAsync(WebApplicationFactory<ApiMarker> factory, string? email, HttpTransportType transport)
        => StartAsync(factory, new HubReceiverOptions { Email = email, Transport = transport });

    // Starts the connection and returns once it is in its groups. A refused negotiate throws the client's
    // HttpRequestException, whose StatusCode is the server's answer.
    public static async Task<HubReceiver> StartAsync(WebApplicationFactory<ApiMarker> factory, HubReceiverOptions options)
    {
        var receiver = new HubReceiver(factory, options);
        try
        {
            await receiver.Connection.StartAsync();
            await Should.ThrowAsync<HubException>(() => receiver.Connection.InvokeAsync(GROUPS_JOINED_PROBE));
        }
        catch
        {
            await receiver.DisposeAsync();
            throw;
        }
        return receiver;
    }

    // The next frame received, whatever its type, waiting up to 10 s.
    public async Task<JsonElement> NextAsync()
    {
        using var timeout = new CancellationTokenSource(WAIT);
        return await _events.Reader.ReadAsync(timeout.Token);
    }

    // The next frame of this type, skipping frames of any other type, waiting up to 10 s in all.
    public async Task<JsonElement> NextAsync(string type)
    {
        using var timeout = new CancellationTokenSource(WAIT);
        while (true)
        {
            var frame = await _events.Reader.ReadAsync(timeout.Token);
            if (frame.GetProperty("type").GetString() == type)
            {
                return frame;
            }
        }
    }

    // Completes when the server closes or aborts the connection, waiting up to 10 s.
    public async Task ClosedAsync()
    {
        using var timeout = new CancellationTokenSource();
        if (await Task.WhenAny(_closed.Task, Task.Delay(WAIT, timeout.Token)) != _closed.Task)
        {
            throw new TimeoutException($"The server did not close the connection within {WAIT.TotalSeconds} s");
        }
        await timeout.CancelAsync();
    }

    public ValueTask DisposeAsync() => Connection.DisposeAsync();

    private static Dictionary<string, string> HeadersOf(HubReceiverOptions options)
    {
        var headers = new Dictionary<string, string>();
        if (options.Email is { } email)
        {
            headers[TestAuthHandler.HEADER] = email;
        }
        if (options.Cookie is { } cookie)
        {
            headers["Cookie"] = cookie;
        }
        if (options.Bearer is { } bearer)
        {
            headers["Authorization"] = $"Bearer {bearer}";
        }
        if (options.Origin is { } origin)
        {
            headers["Origin"] = origin;
        }
        return headers;
    }

    private static Uri UrlOf(Uri baseAddress, HubReceiverOptions options)
    {
        var url = new Uri(baseAddress, LiveHub.PATH);
        return options.AccessToken is { } accessToken
            ? new UriBuilder(url) { Query = "access_token=" + Uri.EscapeDataString(accessToken) }.Uri
            : url;
    }
}
