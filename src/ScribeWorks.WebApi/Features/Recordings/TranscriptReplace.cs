using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Recordings.Contracts;

namespace ScribeWorks.WebApi.Features.Recordings;

// Replaces the transcript of a recording the phone already uploaded (K7, D19). 404 for someone else's, deleted or unknown;
// 409 transcript_busy while speakers, clean-up or the summary of the recording is running.
public interface ITranscriptReplace
{
    Task ReplaceAsync(Guid id, ReplaceTranscriptRequest request);
}

[RegisterPerRequest(For = typeof(ITranscriptReplace))]
public class TranscriptReplace : ITranscriptReplace
{
    // S1135 flags every to-do note; this one is the point where the transcript route gets its behaviour.
#pragma warning disable S1135
    // TODO: replace the transcript, the languages and the speakers, then queue the summary and clean-up again.
    public Task ReplaceAsync(Guid id, ReplaceTranscriptRequest request) => throw new NotImplementedException();
#pragma warning restore S1135
}
