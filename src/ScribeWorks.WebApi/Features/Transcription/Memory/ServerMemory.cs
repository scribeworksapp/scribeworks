using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Transcription.Memory;

// Stand-in: the limit is not known.
// TODO: the reader of the container's and the host's memory limit replaces this.
[RegisterSingleton(For = typeof(IServerMemory))]
public sealed class ServerMemory : IServerMemory
{
    public long? LimitBytes() => null;
}
