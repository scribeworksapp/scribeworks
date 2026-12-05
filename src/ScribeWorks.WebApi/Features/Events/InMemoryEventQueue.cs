using System.Threading.Channels;

namespace ScribeWorks.WebApi.Features.Events;

// The queue for one instance: an unbounded channel, so publishing never waits. Events still queued when the process stops
// are lost.
public sealed class InMemoryEventQueue : IEventQueue
{
    private readonly Channel<string> _channel = Channel.CreateUnbounded<string>(new UnboundedChannelOptions { SingleReader = true });

    public ValueTask EnqueueAsync(string json, CancellationToken ct) => _channel.Writer.WriteAsync(json, ct);

    public IAsyncEnumerable<string> ReadAllAsync(CancellationToken ct) => _channel.Reader.ReadAllAsync(ct);
}
