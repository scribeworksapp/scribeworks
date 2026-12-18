using ScribeWorks.WebApi.Features.Recordings.Contracts;

namespace ScribeWorks.WebApi.Features.Transcription.Requests;

// Ask the server to transcribe a recording again (K4).
public interface IServerTranscriptionRequests
{
    // 404 for anyone but the owner. 409 transcript_busy, no_audio_on_server or server_transcription_off.
    Task<TranscriptionStatusView> RequestAsync(Guid recordingId, string? model);
}
