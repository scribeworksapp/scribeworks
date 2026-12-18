using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Transcription.Requests;

[RegisterPerRequest(For = typeof(IServerTranscriptionRequests))]
public class ServerTranscriptionRequests(
    AppDbContext db,
    ISpeakerGuard guard,
    ICurrentUser currentUser,
    ISpeechModelChoice choice,
    ITranscriptionStatusViews views,
    ILiveEvents live,
    TranscriptionSignal signal,
    TimeProvider clock) : IServerTranscriptionRequests
{
    public const string BUSY = "transcript_busy";

    public const string NO_AUDIO = "no_audio_on_server";

    public async Task<TranscriptionStatusView> RequestAsync(Guid recordingId, string? model)
    {
        var recording = await guard.FindAsync(recordingId);
        if (recording.AudioBlobKey == null)
        {
            throw new ConflictException(NO_AUDIO);
        }

        await EnsureNotBusyAsync(recording);
        var pick = await choice.ChooseAsync(model ?? recording.TranscribeModel);
        recording.TranscribeState = TranscribeState.Queued;
        recording.TranscribeModel = pick.Ref;
        recording.TranscribeModelNote = pick.Note;
        recording.TranscribeAttempts = 0;
        recording.TranscribeError = null;
        recording.TranscribeProgress = 0;
        recording.TranscribeQueuedAt = clock.GetUtcNow();
        recording.TranscribeClaimedBy = null;
        recording.TranscribeLeaseUntil = null;
        recording.TranscribeRequestedBy = currentUser.Id;
        await db.SaveChangesAsync();
        await live.ToPersonAsync(recording.UserId, new RecordingChanged(recording.Id));
        signal.Wake();
        return await views.BuildAsync(recording, isOwner: true);
    }

    // A transcription, speakers, clean-up or the summary is waiting or running: the lines would be replaced under it.
    private async Task EnsureNotBusyAsync(Recording recording)
    {
        var cleanup = await db.CleanTranscripts.AsNoTracking().Where(t => t.RecordingId == recording.Id).Select(t => (CleanTranscriptState?)t.State).SingleOrDefaultAsync();
        var summary = await db.Summaries.AsNoTracking().Where(s => s.RecordingId == recording.Id).Select(s => (SummaryState?)s.State).SingleOrDefaultAsync();
        if (recording.TranscribeState is TranscribeState.Queued or TranscribeState.Running
            || recording.SpeakersState is SpeakersState.Queued or SpeakersState.Running
            || cleanup is CleanTranscriptState.Queued or CleanTranscriptState.Running
            || summary is SummaryState.Queued or SummaryState.Detecting or SummaryState.Summarising or SummaryState.Combining)
        {
            throw new ConflictException(BUSY);
        }
    }
}
