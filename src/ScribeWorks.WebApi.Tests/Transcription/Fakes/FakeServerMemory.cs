using ScribeWorks.WebApi.Features.Transcription.Memory;

namespace ScribeWorks.WebApi.Tests.Transcription.Fakes;

// The server's memory limit, set by the test. Unknown (null) until it says.
public sealed class FakeServerMemory : IServerMemory
{
    private readonly object _lock = new();
    private long? _limit;

    public void Set(long? limitBytes)
    {
        lock (_lock)
        {
            _limit = limitBytes;
        }
    }

    public long? LimitBytes()
    {
        lock (_lock)
        {
            return _limit;
        }
    }
}
