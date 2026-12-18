using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Speakers;

// Runs the diarizer: one recording at a time, newest first.
public interface ISpeakerJobs
{
    // Called by RecordingService.PutAudioAsync once the audio is saved.
    Task EnqueueAsync(Guid recordingId);

    // Queues a new run. The caller has already checked the recording is theirs, idle and has audio.
    Task IdentifyAsync(Guid recordingId, IdentifyRequest request);
}

[RegisterPerRequest(For = typeof(ISpeakerJobs))]
public class SpeakerJobs(AppDbContext db, ISpeakerGuard guard, ILiveEvents live, SpeakerJobSignal signal) : ISpeakerJobs
{
    // Audio that arrives for a recording with no run yet starts one. A recording that was already looked at keeps its speakers;
    // the person asks again with Identify.
    public async Task EnqueueAsync(Guid recordingId)
    {
        var recording = await db.Recordings.SingleOrDefaultAsync(r => r.Id == recordingId && r.DeletedAt == null);
        if (recording is not { AudioBlobKey: not null, SpeakersState: SpeakersState.None, TranscribeState: TranscribeState.None or TranscribeState.Done })
        {
            return;
        }

        await QueueAsync(recording, keepFixes: false, expectedSpeakers: null);
    }

    public async Task IdentifyAsync(Guid recordingId, IdentifyRequest request)
    {
        var recording = await guard.FindEditableAsync(recordingId);
        if (recording.TranscribeState is TranscribeState.WaitingAudio or TranscribeState.Queued or TranscribeState.Running)
        {
            // Speakers are found for the lines the server is still making, when they are there.
            throw new ConflictException(SpeakerGuard.BUSY);
        }

        await QueueAsync(recording, request.KeepFixes ?? true, request.ExpectedSpeakers);
    }

    private async Task QueueAsync(Recording recording, bool keepFixes, int? expectedSpeakers)
    {
        recording.SpeakersState = SpeakersState.Queued;
        recording.SpeakersProgress = 0;
        recording.SpeakersError = null;
        recording.SpeakersKeepFixes = keepFixes;
        recording.SpeakersExpected = expectedSpeakers;
        await db.SaveChangesAsync();
        await live.ToPersonAsync(recording.UserId, new RecordingChanged(recording.Id));
        signal.Wake();
    }
}
