using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers;

// The voice reader at the boundary: voices scripted per audio blob key, the keys it was asked for, and a failure on demand.
public sealed class FakeSpeakerVoiceReader : ISpeakerVoiceReader
{
    private readonly object _lock = new();
    private readonly Dictionary<string, IReadOnlyDictionary<int, ClusterVoice>> _scripted = [];
    private readonly List<string> _asked = [];
    private Exception? _failure;

    // The audio blob keys it was asked for, in order.
    public IReadOnlyList<string> Asked
    {
        get
        {
            lock (_lock)
            {
                return [.. _asked];
            }
        }
    }

    // The voices (by speaker number) returned for this audio blob key. Any other key has none.
    public void Script(string audioBlobKey, params (int Speaker, ClusterVoice Voice)[] voices)
    {
        lock (_lock)
        {
            _scripted[audioBlobKey] = voices.ToDictionary(v => v.Speaker, v => v.Voice);
        }
    }

    public void ScriptFailure(Exception failure)
    {
        lock (_lock)
        {
            _failure = failure;
        }
    }

    public void Reset()
    {
        lock (_lock)
        {
            _scripted.Clear();
            _asked.Clear();
            _failure = null;
        }
    }

    public Task<IReadOnlyDictionary<int, ClusterVoice>> VoicesAsync(
        string audioBlobKey, IReadOnlyDictionary<int, IReadOnlyList<SpeakerTurn>> turnsBySpeaker, CancellationToken ct)
    {
        lock (_lock)
        {
            _asked.Add(audioBlobKey);
            if (_failure != null)
            {
                return Task.FromException<IReadOnlyDictionary<int, ClusterVoice>>(_failure);
            }

            var voices = _scripted.TryGetValue(audioBlobKey, out var scripted)
                ? scripted.Where(v => turnsBySpeaker.ContainsKey(v.Key)).ToDictionary(v => v.Key, v => v.Value)
                : [];
            return Task.FromResult<IReadOnlyDictionary<int, ClusterVoice>>(voices);
        }
    }
}
