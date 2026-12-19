using System.Net;

namespace ScribeWorks.WebApi.Tests.Transcription.Cloud;

// The "speech" socket: keeps each request's headers and body (read before the request is disposed) and answers from a script.
public sealed class SpeechHandler : HttpMessageHandler
{
    public const string OK = """{"text":" hello there "}""";

    private readonly object _lock = new();
    private readonly List<SeenRequest> _seen = [];
    private TaskCompletionSource _arrived = NewSignal();

    public Func<int, HttpResponseMessage> Respond { get; set; } = _ => Json(HttpStatusCode.OK, OK);

    // Requests arrive and are never answered, until the caller gives up.
    public bool Hang { get; set; }

    public IReadOnlyList<SeenRequest> Seen
    {
        get
        {
            lock (_lock)
            {
                return [.. _seen];
            }
        }
    }

    public void Reset()
    {
        lock (_lock)
        {
            _seen.Clear();
        }

        Respond = _ => Json(HttpStatusCode.OK, OK);
        Hang = false;
    }

    // Completes once this many requests have arrived.
    public async Task WaitForRequestAsync(int count)
    {
        while (true)
        {
            Task next;
            lock (_lock)
            {
                if (_seen.Count >= count)
                {
                    return;
                }

                next = _arrived.Task;
            }

            await next;
        }
    }

    public static HttpResponseMessage Json(HttpStatusCode status, string body) => new(status) { Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json") };

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var body = request.Content == null ? [] : await request.Content.ReadAsByteArrayAsync(cancellationToken);
        var contentType = request.Content?.Headers.ContentType?.ToString() ?? string.Empty;
        int number;
        lock (_lock)
        {
            number = _seen.Count;
            _seen.Add(new SeenRequest(request.Method, request.RequestUri!, request.Headers.Authorization?.ToString(), contentType, body));
            _arrived.TrySetResult();
            _arrived = NewSignal();
        }

        if (Hang)
        {
            await Task.Delay(Timeout.Infinite, cancellationToken);
        }

        return Respond(number);
    }

    private static TaskCompletionSource NewSignal() => new(TaskCreationOptions.RunContinuationsAsynchronously);
}
