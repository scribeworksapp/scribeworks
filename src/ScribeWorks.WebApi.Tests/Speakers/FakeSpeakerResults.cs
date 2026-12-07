using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers;

// Records what a run asked to be saved, so a test can check the queue without the assigning step.
public sealed class FakeSpeakerResults : ISpeakerResults
{
    private readonly object _lock = new();
    private readonly List<ApplyCall> _calls = [];

    public IReadOnlyList<ApplyCall> Calls
    {
        get
        {
            lock (_lock)
            {
                return [.. _calls];
            }
        }
    }

    public Task<IReadOnlyDictionary<int, int>> ApplyAsync(Guid recordingId, IReadOnlyList<SpeakerTurn> turns, bool keepFixes, IReadOnlyList<int?>? segmentClusters = null)
    {
        lock (_lock)
        {
            _calls.Add(new ApplyCall(recordingId, turns, keepFixes, segmentClusters));
        }

        return Task.FromResult<IReadOnlyDictionary<int, int>>(new Dictionary<int, int>());
    }
}
