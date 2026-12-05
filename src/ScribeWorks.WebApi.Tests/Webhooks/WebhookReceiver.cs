using System.Net;
using System.Text;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// One request a webhook client sent: where, with which headers (one "name: value" per line) and what body.
public sealed record ReceivedRequest(string Url, string Method, IReadOnlyDictionary<string, string> Headers, string Body);

// The handler behind both webhook HTTP clients in a test host: replies are queued per URL (200 when none is queued) and
// every request is kept. A queued reply is a status code, or an exception to throw (a refused connection, a timeout).
public sealed class WebhookReceiver : HttpMessageHandler
{
    private static readonly TimeSpan WAIT_LIMIT = TimeSpan.FromSeconds(5);

    private readonly Lock _lock = new();
    private readonly List<ReceivedRequest> _requests = [];
    private readonly Dictionary<string, Queue<Func<HttpResponseMessage>>> _replies = [];

    public IReadOnlyList<ReceivedRequest> Requests
    {
        get
        {
            lock (_lock)
            {
                return [.. _requests];
            }
        }
    }

    public void Reply(string url, HttpStatusCode status, string body = "")
        => Queue(url, () => new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "text/plain") });

    public void Fail(string url, Exception error) => Queue(url, () => throw error);

    // Waits until at least this many requests have arrived, for up to five seconds.
    public async Task WaitForAsync(int count)
    {
        using var limit = new CancellationTokenSource(WAIT_LIMIT);
        while (Requests.Count < count)
        {
            try
            {
                await Task.Delay(10, limit.Token);
            }
            catch (OperationCanceledException)
            {
                throw new TimeoutException($"Expected {count} webhook request(s) within {WAIT_LIMIT.TotalSeconds} seconds, saw {Requests.Count}.");
            }
        }
    }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var url = request.RequestUri!.ToString();
        var headers = request.Headers.Concat(request.Content?.Headers ?? Enumerable.Empty<KeyValuePair<string, IEnumerable<string>>>())
            .ToDictionary(h => h.Key.ToLowerInvariant(), h => string.Join(", ", h.Value));
        var body = request.Content == null ? "" : await request.Content.ReadAsStringAsync(cancellationToken);
        Func<HttpResponseMessage>? reply = null;
        lock (_lock)
        {
            _requests.Add(new ReceivedRequest(url, request.Method.Method, headers, body));
            if (_replies.TryGetValue(url, out var queued) && queued.Count > 0)
            {
                reply = queued.Dequeue();
            }
        }
        return reply?.Invoke() ?? new HttpResponseMessage(HttpStatusCode.OK);
    }

    private void Queue(string url, Func<HttpResponseMessage> reply)
    {
        lock (_lock)
        {
            if (!_replies.TryGetValue(url, out var queued))
            {
                _replies[url] = queued = new Queue<Func<HttpResponseMessage>>();
            }
            queued.Enqueue(reply);
        }
    }
}
