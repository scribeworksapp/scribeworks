using System.Net;

namespace ScribeWorks.AppCompat.Tests.Journeys;

// Answers a release's asset URL with the file registered for its tag, or 404.
public sealed class StubHandler : HttpMessageHandler
{
    private readonly Dictionary<string, string> _assets = [];
    private readonly HashSet<string> _broken = [];

    public void Publish(string tag, string script) => _assets[tag] = script;

    // The release's download answers 500.
    public void Break(string tag) => _broken.Add(tag);

    public void Retract(string tag) => _assets.Remove(tag);

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var tag = request.RequestUri!.Segments[^2].TrimEnd('/');
        if (_broken.Contains(tag))
        {
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.InternalServerError));
        }

        return Task.FromResult(_assets.TryGetValue(tag, out var script)
            ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(script) }
            : new HttpResponseMessage(HttpStatusCode.NotFound));
    }
}
