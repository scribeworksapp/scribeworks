using ScribeWorks.WebApi.Features.Transcription.Memory;

namespace ScribeWorks.WebApi.Tests.Transcription.Admin;

// A server with no known limit that runs a step of the test each time the limit is read.
public sealed class LocalHookedMemory(Action onRead) : IServerMemory
{
    public long? LimitBytes()
    {
        onRead();
        return null;
    }
}
