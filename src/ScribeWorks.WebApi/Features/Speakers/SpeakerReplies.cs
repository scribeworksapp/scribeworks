using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Speakers;

// How every speaker command answers: with the recording's view as it is after the change.
public interface ISpeakerReplies
{
    // Awaits the change and returns the recording's view.
    Task<RecordingPageView> AfterAsync(Guid recordingId, Task change);

    // Checks the recording is the caller's, idle and has audio (404, 409 speakers_busy, 409 needs_audio), queues the run
    // and returns the recording's view.
    Task<RecordingPageView> AfterIdentifyAsync(Guid recordingId, IdentifyRequest request);
}

[RegisterPerRequest(For = typeof(ISpeakerReplies))]
public class SpeakerReplies(IRecordingService recordings, ISpeakerGuard guard, ISpeakerJobs jobs) : ISpeakerReplies
{
    public const string NEEDS_AUDIO = "needs_audio";
    public const string INVALID_REQUEST = "invalid_request";

    public async Task<RecordingPageView> AfterAsync(Guid recordingId, Task change)
    {
        await change;
        return await recordings.GetAsync(recordingId);
    }

    public async Task<RecordingPageView> AfterIdentifyAsync(Guid recordingId, IdentifyRequest request)
    {
        var recording = await guard.FindEditableAsync(recordingId);
        if (request.KeepFixes == null || request.ExpectedSpeakers is < 1 or > 50)
        {
            throw new BadRequestException(INVALID_REQUEST);
        }

        if (recording.AudioBlobKey == null)
        {
            throw new ConflictException(NEEDS_AUDIO);
        }

        return await AfterAsync(recordingId, jobs.IdentifyAsync(recordingId, request));
    }
}
