namespace ScribeWorks.WebApi.Features.Corrections.Data;

// Why a transcription run exists. Stored by name.
public enum TranscriptionRunSource
{
    // The phone's first transcript, sent with the recording.
    Upload,

    // A Transcribe again from the phone.
    Again,

    // Made by the migration for a recording that was there before runs were kept.
    Backfill,

    // Made by the server's own transcription of the uploaded audio.
    Server,
}
