using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Matching;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles;

// Owner matching at the boundary (one per fixture, shared by its tests, so a test filters the lists by its own recording id): it records every call, answers WantsVoices as scripted, and can throw from the Apply calls.
// A test can also set OnPhoneHint to look at the database at the moment the hint is handed over.
public sealed class RecordingOwnerVoiceMatching : IOwnerVoiceMatching
{
    public sealed record MatchingApplied(Guid RecordingId, IReadOnlyDictionary<int, int> NumberOfCluster, IReadOnlyDictionary<int, ClusterVoice> Voices);

    public sealed record MatchingHint(Guid RecordingId, PhoneOwnerHint? Hint, bool HasAudio);

    private readonly object _lock = new();
    private readonly List<Guid> _asked = [];
    private readonly List<MatchingApplied> _applied = [];
    private readonly List<MatchingHint> _hints = [];
    private readonly List<Guid> _arrived = [];
    private bool _wants;
    private Exception? _failure;

    // Called inside ApplyPhoneHintAsync with the recording, before it returns.
    public Func<Recording, Task>? OnPhoneHint { get; set; }

    public IReadOnlyList<Guid> AskedFor(Guid recordingId) => Copy(_asked).Where(id => id == recordingId).ToList();

    public IReadOnlyList<MatchingApplied> AppliedTo(Guid recordingId) => Copy(_applied).Where(a => a.RecordingId == recordingId).ToList();

    public IReadOnlyList<MatchingHint> HintsFor(Guid recordingId) => Copy(_hints).Where(h => h.RecordingId == recordingId).ToList();

    public IReadOnlyList<Guid> ArrivedFor(Guid recordingId) => Copy(_arrived).Where(id => id == recordingId).ToList();

    public void ScriptWantsVoices(bool wants)
    {
        lock (_lock)
        {
            _wants = wants;
        }
    }

    // The next ApplyAsync calls throw this.
    public void ScriptFailure(Exception? failure)
    {
        lock (_lock)
        {
            _failure = failure;
        }
    }

    public Task<bool> WantsVoicesAsync(Guid recordingId)
    {
        lock (_lock)
        {
            _asked.Add(recordingId);
            return Task.FromResult(_wants);
        }
    }

    public Task ApplyAsync(Guid recordingId, IReadOnlyDictionary<int, int> numberOfCluster, IReadOnlyDictionary<int, ClusterVoice> voices)
    {
        lock (_lock)
        {
            _applied.Add(new MatchingApplied(recordingId, new Dictionary<int, int>(numberOfCluster), new Dictionary<int, ClusterVoice>(voices)));
            return _failure != null ? Task.FromException(_failure) : Task.CompletedTask;
        }
    }

    public async Task ApplyPhoneHintAsync(Recording recording, PhoneOwnerHint? hint, bool hasAudio)
    {
        lock (_lock)
        {
            _hints.Add(new MatchingHint(recording.Id, hint, hasAudio));
        }

        if (OnPhoneHint != null)
        {
            await OnPhoneHint(recording);
        }
    }

    public Task AudioArrivedAsync(Guid recordingId)
    {
        lock (_lock)
        {
            _arrived.Add(recordingId);
            return Task.CompletedTask;
        }
    }

    private List<T> Copy<T>(List<T> list)
    {
        lock (_lock)
        {
            return [.. list];
        }
    }
}
