using System.Threading.Channels;

namespace ScribeWorks.WebApi.Features.Events;

// The queue for one instance: an unbounded channel, so publishing never waits. EventDispatcher saves what is still queued when the
// host stops and puts it back at the next start.
public sealed class InMemoryEventQueue : IEventQueue
{
    private readonly Channel<string> _channel = Channel.CreateUnbounded<string>(new UnboundedChannelOptions { SingleReader = true });

    public ValueTask EnqueueAsync(string json, CancellationToken ct) => _channel.Writer.WriteAsync(json, ct);

    public IAsyncEnumerable<string> ReadAllAsync(CancellationToken ct) => _channel.Reader.ReadAllAsync(ct);

    // Takes out everything queued right now. Only for the dispatcher's shutdown, once nothing is reading.
    public IReadOnlyList<string> TakeAllQueued()
    {
        var taken = new List<string>();
        while (_channel.Reader.TryRead(out var json))
        {
            taken.Add(json);
        }
        return taken;
    }
}
