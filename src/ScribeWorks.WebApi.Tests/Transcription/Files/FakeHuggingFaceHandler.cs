using System.Collections.Concurrent;
using System.Net;

namespace ScribeWorks.WebApi.Tests.Transcription.Files;

// The "speech-models" socket: serves the bytes registered for a URL and counts the requests. A URL can be told to serve other bytes
// than the model pins, to stop short, or to stall halfway through until the caller gives up.
public sealed class FakeHuggingFaceHandler : HttpMessageHandler
{
    private readonly ConcurrentDictionary<string, byte[]> _content = new();
    private readonly ConcurrentDictionary<string, int> _requests = new();
    private readonly ConcurrentDictionary<string, int> _stallAt = new();
    private readonly ConcurrentDictionary<string, int> _stopAt = new();
    private volatile TaskCompletionSource _held = Released();
    private readonly TaskCompletionSource _firstRequest = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly TaskCompletionSource _stalled = new(TaskCreationOptions.RunContinuationsAsynchronously);

    // Completes when the first request arrives.
    public Task FirstRequest => _firstRequest.Task;

    // Completes when a stalling URL has sent the bytes before its stall point.
    public Task Stalled => _stalled.Task;

    public int Requests(string url) => _requests.GetValueOrDefault(url);

    public void Serve(FakeSpeechModel model)
    {
        foreach (var (url, bytes) in model.ContentByUrl)
        {
            _content[url] = bytes;
        }
    }

    public void ServeInstead(string url, byte[] bytes) => _content[url] = bytes;

    // Ends the body after this many bytes, as a dropped connection does.
    public void StopShort(string url, int bytes) => _stopAt[url] = bytes;

    // Sends this many bytes and then waits for the caller's token.
    public void StallAfter(string url, int bytes) => _stallAt[url] = bytes;

    // Requests wait until Release.
    public void Hold() => _held = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

    public void Release() => _held.TrySetResult();

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var url = request.RequestUri!.ToString();
        _requests.AddOrUpdate(url, 1, (_, n) => n + 1);
        _firstRequest.TrySetResult();
        await Task.WhenAny(_held.Task, Task.Delay(Timeout.Infinite, cancellationToken));
        cancellationToken.ThrowIfCancellationRequested();
        if (!_content.TryGetValue(url, out var bytes))
        {
            return new HttpResponseMessage(HttpStatusCode.NotFound);
        }

        // The body comes in small pieces, as it does off a socket.
        var data = _stopAt.TryGetValue(url, out var stopAt) ? bytes[..stopAt] : bytes;
        Stream body = new PiecewiseStream(data, _stallAt.GetValueOrDefault(url, int.MaxValue), _stalled);
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(body) };
    }

    private static TaskCompletionSource Released()
    {
        var released = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        released.SetResult();
        return released;
    }

    private sealed class PiecewiseStream(byte[] bytes, int stallAt, TaskCompletionSource stalled) : Stream
    {
        private int _position;

        public override bool CanRead => true;

        public override bool CanSeek => false;

        public override bool CanWrite => false;

        public override long Length => throw new NotSupportedException();

        public override long Position
        {
            get => _position;
            set => throw new NotSupportedException();
        }

        public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        {
            if (_position >= bytes.Length)
            {
                return 0;
            }

            if (_position >= stallAt)
            {
                stalled.TrySetResult();
                await Task.Delay(Timeout.Infinite, cancellationToken);
            }

            var count = Math.Min(Math.Min(buffer.Length, Math.Min(stallAt, bytes.Length) - _position), 16384);
            bytes.AsMemory(_position, count).CopyTo(buffer);
            _position += count;
            return count;
        }

#pragma warning disable AG0022 // Stream's own contract has the sync and async pairs.
        public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException();

        public override void Flush()
        {
        }

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();

        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
#pragma warning restore AG0022
    }
}
