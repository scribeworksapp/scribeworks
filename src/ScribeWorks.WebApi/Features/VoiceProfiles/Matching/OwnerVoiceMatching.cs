using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Matching;

// Names the recording owner's own voice among a recording's speakers, and nobody else's: only the owner's profile is ever compared.
public interface IOwnerVoiceMatching
{
    // True when the switch is on and the owner has a usable profile. The speaker job asks before it finds speakers and passes the answer on.
    Task<bool> WantsVoicesAsync(Guid recordingId);

    // Called by the speaker job after it saved the speakers and the stored turns, from the same scope and inside the same
    // transaction, before it commits. numberOfCluster is the cluster to speaker Number map; voices is keyed by cluster.
    Task ApplyAsync(Guid recordingId, IReadOnlyDictionary<int, int> numberOfCluster, IReadOnlyDictionary<int, ClusterVoice> voices);

    // Called on both phone paths once the speakers are in the context. It reads the speakers from this scope's context (unsaved
    // rows included) and changes only voice columns and a name a match gave.
    Task ApplyPhoneHintAsync(Recording recording, PhoneOwnerHint? hint, bool hasAudio);

    // Called when a recording's audio has been stored, after the speaker job was queued, so a phone's hint can be checked against it.
    Task AudioArrivedAsync(Guid recordingId);
}

[RegisterPerRequest(For = typeof(IOwnerVoiceMatching))]
public class OwnerVoiceMatching : IOwnerVoiceMatching
{
    // Stub: true when the switch is on and the owner has a usable profile.
    public Task<bool> WantsVoicesAsync(Guid recordingId) => Task.FromResult(false);

    // Stub: compare each speaker's voice with the owner's profile and mark the speakers.
    public Task ApplyAsync(Guid recordingId, IReadOnlyDictionary<int, int> numberOfCluster, IReadOnlyDictionary<int, ClusterVoice> voices) => Task.CompletedTask;

    // Stub: mark the speaker the phone named as the owner, and check it against the audio when there is some.
    public Task ApplyPhoneHintAsync(Recording recording, PhoneOwnerHint? hint, bool hasAudio) => Task.CompletedTask;

    // Stub: check a phone's hint against the audio that has just arrived.
    public Task AudioArrivedAsync(Guid recordingId) => Task.CompletedTask;
}
