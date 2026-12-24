using System.Collections.Concurrent;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Journey;

// Keeps every reply of the client it wraps.
public sealed class ReplyTape(string by, ConcurrentQueue<Reply> into) : DelegatingHandler
{
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var response = await base.SendAsync(request, cancellationToken);
        var body = response.Content.Headers.ContentType?.MediaType is "audio/mp4" or "audio/webm" ? string.Empty : await response.Content.ReadAsStringAsync(cancellationToken);
        into.Enqueue(new Reply(by, $"{request.Method} {request.RequestUri?.PathAndQuery}", (int)response.StatusCode, body));
        return response;
    }
}
