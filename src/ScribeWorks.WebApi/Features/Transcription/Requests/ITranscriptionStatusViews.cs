using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Transcription.Requests;

// The recording page's server transcription state (K5).
public interface ITranscriptionStatusViews
{
    Task<TranscriptionStatusView> BuildAsync(Recording recording, bool isOwner);
}
