using System.Threading.Channels;
using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Matching;

// The recordings whose audio has arrived after a phone's hint, waiting for their voice check (D34). One reader: VoiceCheckWorker.
[RegisterSingleton]
public sealed class VoiceCheckQueue
{
    private readonly Channel<Guid> _channel = Channel.CreateUnbounded<Guid>(new UnboundedChannelOptions { SingleReader = true });

    public ChannelReader<Guid> Reader => _channel.Reader;

    public void Enqueue(Guid recordingId) => _channel.Writer.TryWrite(recordingId);
}
