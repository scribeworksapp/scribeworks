using ScribeWorks.WebApi.Features.Transcription.Files;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Tests.Transcription.Fakes;

namespace ScribeWorks.WebApi.Tests.Transcription.Admin;

// Background downloads at the boundary: Start records the model and shows 40 percent until the test finishes it, and finishing
// brings the files to the fake cache the way the real download does. Nothing here reaches the network.
public sealed class LocalFakeModelDownloads(FakeModelCache cache) : IModelDownloads
{
    private readonly object _lock = new();
    private readonly Dictionary<string, int> _running = [];
    private readonly List<string> _started = [];

    public IReadOnlyList<string> Started
    {
        get
        {
            lock (_lock)
            {
                return [.. _started];
            }
        }
    }

    public void Start(string modelId)
    {
        lock (_lock)
        {
            _started.Add(modelId);
            _running[modelId] = 40;
        }
    }

    public int? Progress(string modelId)
    {
        lock (_lock)
        {
            return _running.TryGetValue(modelId, out var percent) ? percent : null;
        }
    }

    public async Task FinishAsync(string modelId)
    {
        await cache.EnsureLocalAsync(SpeechModelCatalog.Find(modelId)!, null, CancellationToken.None);
        lock (_lock)
        {
            _running.Remove(modelId);
        }
    }

    public void Reset()
    {
        lock (_lock)
        {
            _running.Clear();
            _started.Clear();
        }
    }
}
