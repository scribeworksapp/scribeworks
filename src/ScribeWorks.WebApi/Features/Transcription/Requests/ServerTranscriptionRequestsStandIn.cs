#pragma warning disable S1135 // The brief asks for plain TODO comments on temporary behaviour.
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Features.Transcription.Requests;

// TODO: S-create replaces this with the real request: the checks, the model choice and queueing the job. Until then it checks the owner and answers a queued status.
[RegisterPerRequest(For = typeof(IServerTranscriptionRequests))]
public class ServerTranscriptionRequestsStandIn(ISpeakerGuard guard) : IServerTranscriptionRequests
{
    public async Task<TranscriptionStatusView> RequestAsync(Guid recordingId, string? model)
    {
        await guard.FindAsync(recordingId);
        return new TranscriptionStatusView("queued", null, 1, "Waiting for the server", null, "Whisper large-v3-turbo · int8", null, null, false);
    }
}
