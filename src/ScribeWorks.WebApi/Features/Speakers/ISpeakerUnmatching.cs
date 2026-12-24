namespace ScribeWorks.WebApi.Features.Speakers;

public interface ISpeakerUnmatching
{
    // Takes a colleague's match off a speaker: by the recording's owner, or by the matched person if they can open the recording.
    // The person is never matched in that recording again. 404 for anyone else and for a speaker that isn't a colleague's match;
    // 409 speakers_busy while speakers are queued or running.
    Task UnmatchAsync(Guid recordingId, Guid speakerId);
}
