using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Recordings;

// Replaces the transcript of a recording the phone already uploaded (K7, D19). 404 for someone else's, deleted or unknown;
// 409 transcript_busy while speakers, clean-up or the summary of the recording is running.
public interface ITranscriptReplace
{
    Task ReplaceAsync(Guid id, ReplaceTranscriptRequest request);
}

// The request side: finds the recording as its owner and hands it to ITranscriptApply, which does the work and is also what a
// background job calls.
[RegisterPerRequest(For = typeof(ITranscriptReplace))]
public class TranscriptReplace(AppDbContext db, ICurrentUser currentUser, ISpeakerGuard guard, ITranscriptApply apply, ISpeakerJobs speakerJobs, IRecordingEvents events) : ITranscriptReplace
{
    public const string BUSY = TranscriptApply.BUSY;

    public async Task ReplaceAsync(Guid id, ReplaceTranscriptRequest request)
    {
        var recording = await guard.FindAsync(id);
        var wasForServer = recording.TranscribeState != TranscribeState.None;
        var hadLines = !wasForServer || await db.RecordingSegments.AnyAsync(s => s.RecordingId == id);
        await apply.ApplyAsync(recording, request, TranscriptionRunSource.Again, currentUser.Id);
        if (!hadLines)
        {
            // Created for the server, transcribed by the phone after all: these are its first lines, so it is announced like any upload.
            await events.RaiseAsync(EventTypes.TRANSCRIPT_READY, recording.Id, recording.UserId);
        }

        if (wasForServer)
        {
            // Speaker finding waited for the server's lines. It does nothing when the phone sent speakers or they were found already.
            await speakerJobs.EnqueueAsync(id);
        }
    }
}
