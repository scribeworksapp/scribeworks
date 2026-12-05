using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Features.Speakers;

public interface ISpeakerMerging
{
    // 400 invalid_request when it is the speaker itself or not in this recording. Changes data only.
    Task MergeAsync(Guid recordingId, Guid speakerId, MergeSpeakerRequest request);

    // Undoes a merge. No time limit here.
    Task UnmergeAsync(Guid recordingId, Guid speakerId);
}

// S1135 flags the marker as an error; each one stays until the real class replaces this one.
#pragma warning disable S1135
[RegisterPerRequest(For = typeof(ISpeakerMerging))]
public class SpeakerMerging(ISpeakerGuard guard) : ISpeakerMerging
{
    // TODO: merge the speaker into the other one.
    public async Task MergeAsync(Guid recordingId, Guid speakerId, MergeSpeakerRequest request) => await guard.FindEditableAsync(recordingId);

    // TODO: undo the merge.
    public async Task UnmergeAsync(Guid recordingId, Guid speakerId) => await guard.FindEditableAsync(recordingId);
}
#pragma warning restore S1135
