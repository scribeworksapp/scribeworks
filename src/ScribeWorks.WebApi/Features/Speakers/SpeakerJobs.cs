using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Features.Speakers;

// Runs the diarizer: one recording at a time, newest first.
public interface ISpeakerJobs
{
    // Called by RecordingService.PutAudioAsync once the audio is saved.
    Task EnqueueAsync(Guid recordingId);

    // Queues a new run. The caller has already checked the recording is theirs, idle and has audio.
    Task IdentifyAsync(Guid recordingId, IdentifyRequest request);
}

// S1135 flags the marker as an error; each one stays until the real class replaces this one.
#pragma warning disable S1135
[RegisterPerRequest(For = typeof(ISpeakerJobs))]
public class SpeakerJobs(ISpeakerGuard guard) : ISpeakerJobs
{
    // TODO: queue a run for this recording.
    public Task EnqueueAsync(Guid recordingId) => Task.CompletedTask;

    // TODO: queue a run with these choices and set the state to queued.
    public async Task IdentifyAsync(Guid recordingId, IdentifyRequest request) => await guard.FindEditableAsync(recordingId);
}
#pragma warning restore S1135
