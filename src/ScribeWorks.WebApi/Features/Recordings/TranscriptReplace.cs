using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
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
public class TranscriptReplace(ICurrentUser currentUser, ISpeakerGuard guard, ITranscriptApply apply) : ITranscriptReplace
{
    public const string BUSY = TranscriptApply.BUSY;

    public async Task ReplaceAsync(Guid id, ReplaceTranscriptRequest request)
    {
        var recording = await guard.FindAsync(id);
        await apply.ApplyAsync(recording, request, TranscriptionRunSource.Again, currentUser.Id);
    }
}
