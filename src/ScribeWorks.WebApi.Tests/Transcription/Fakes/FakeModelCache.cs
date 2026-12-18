using ScribeWorks.WebApi.Features.Transcription.Files;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Tests.Transcription.Fakes;

// The model files at the boundary: a place per model that a test sets, calls it records, and a model that is "in use".
public sealed class FakeModelCache : IModelCache
{
    private readonly object _lock = new();
    private readonly Dictionary<string, ModelPlace> _places = [];
    private readonly HashSet<string> _inUse = [];
    private readonly List<string> _ensured = [];
    private readonly List<string> _removed = [];

    // The model ids EnsureLocalAsync was asked for, in order.
    public IReadOnlyList<string> Ensured
    {
        get
        {
            lock (_lock)
            {
                return [.. _ensured];
            }
        }
    }

    // The model ids RemoveAsync took away, in order.
    public IReadOnlyList<string> Removed
    {
        get
        {
            lock (_lock)
            {
                return [.. _removed];
            }
        }
    }

    public void SetPlace(string modelId, ModelPlace place)
    {
        lock (_lock)
        {
            _places[modelId] = place;
        }
    }

    // RemoveAsync throws ModelInUseException for this model until Reset.
    public void MarkInUse(string modelId)
    {
        lock (_lock)
        {
            _inUse.Add(modelId);
        }
    }

    public void Reset()
    {
        lock (_lock)
        {
            _places.Clear();
            _inUse.Clear();
            _ensured.Clear();
            _removed.Clear();
        }
    }

    public Task<ModelPlace> PlaceAsync(LocalSpeechModel model, CancellationToken cancellationToken)
    {
        lock (_lock)
        {
            return Task.FromResult(_places.GetValueOrDefault(model.Id, ModelPlace.NotDownloaded));
        }
    }

    // The files are "on this instance" afterwards, and progress runs to 100.
    public Task<string> EnsureLocalAsync(LocalSpeechModel model, IProgress<int>? progress, CancellationToken cancellationToken)
    {
        lock (_lock)
        {
            _ensured.Add(model.Id);
            _places[model.Id] = ModelPlace.OnInstance;
        }

        progress?.Report(100);
        return Task.FromResult(Path.Combine("fake-speech-models", model.Id));
    }

    public Task RemoveAsync(LocalSpeechModel model, CancellationToken cancellationToken)
    {
        lock (_lock)
        {
            if (_inUse.Contains(model.Id))
            {
                throw new ModelInUseException(model.Id);
            }

            _removed.Add(model.Id);
            _places[model.Id] = ModelPlace.NotDownloaded;
        }

        return Task.CompletedTask;
    }
}
