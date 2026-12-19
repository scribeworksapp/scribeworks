namespace ScribeWorks.WebApi.Features.Transcription.Data;

// Where a recording stands with server transcription. None for every recording the phone transcribed. Stored as text.
public enum TranscribeState
{
    None,
    WaitingAudio,
    Queued,
    Running,
    Done,
    Failed,
}
