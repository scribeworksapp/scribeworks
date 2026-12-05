using System.Threading.Channels;
using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Speakers;

// How the queue tells the runner there is something to look at. Wakes coalesce: one pending wake is enough, because the runner
// reads the whole queue from the database each time.
[RegisterSingleton]
public sealed class SpeakerJobSignal
{
    private readonly Channel<bool> _channel = Channel.CreateBounded<bool>(new BoundedChannelOptions(1) { FullMode = BoundedChannelFullMode.DropWrite });

    public void Wake() => _channel.Writer.TryWrite(true);

    public ValueTask<bool> WaitAsync(CancellationToken cancellationToken) => _channel.Reader.ReadAsync(cancellationToken);
}
