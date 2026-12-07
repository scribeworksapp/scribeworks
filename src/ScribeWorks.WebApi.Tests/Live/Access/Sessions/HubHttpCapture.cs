using System.Net;
using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Records the held long-polling poll's 401 on the test client after the server releases it to authentication.
public sealed class HubHttpCapture(LongPollingSessionEndSynchronizer sync) : DelegatingHandler
{
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var response = await base.SendAsync(request, cancellationToken);
        var heldPollResponse = sync.AwaitingHeldPollResponseCapture
            && request.Method == HttpMethod.Get
            && request.RequestUri is { } uri
            && uri.AbsolutePath.EndsWith("/hubs/live", StringComparison.OrdinalIgnoreCase)
            && uri.Query.Contains("id=", StringComparison.Ordinal);
        if (!heldPollResponse)
        {
            return response;
        }

        try
        {
            if (response.StatusCode != HttpStatusCode.Unauthorized)
            {
                return response;
            }

            var bytes = await response.Content.ReadAsByteArrayAsync(cancellationToken);
            var contentType = response.Content.Headers.ContentType;
            response.Content = new ByteArrayContent(bytes);
            if (contentType != null)
            {
                response.Content.Headers.ContentType = contentType;
            }
            var body = bytes.Length == 0 ? null : JsonNode.Parse(bytes);
            sync.RecordHeldPollResponse(response.StatusCode, body?["error"]?.GetValue<string>());
            return response;
        }
        finally
        {
            sync.EndCapturingHeldPollResponse();
        }
    }
}
