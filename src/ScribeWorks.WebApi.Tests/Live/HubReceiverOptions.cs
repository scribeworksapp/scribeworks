using Microsoft.AspNetCore.Http.Connections;

namespace ScribeWorks.WebApi.Tests.Live;

// How a HubReceiver connects: as a person named by email (the test sign-in header), with a raw Cookie header, with a device
// secret as an Authorization bearer header or as the access_token query (as a phone's WebSocket sends it), and with an
// Origin header. Every header rides on the negotiate request, the transport's requests and the WebSocket upgrade. Nothing
// set is a signed-out connection.
public sealed record HubReceiverOptions
{
    public HttpTransportType Transport { get; init; } = HttpTransportType.WebSockets;

    public string? Email { get; init; }

    public string? Cookie { get; init; }

    public string? Bearer { get; init; }

    public string? AccessToken { get; init; }

    public string? Origin { get; init; }
}
