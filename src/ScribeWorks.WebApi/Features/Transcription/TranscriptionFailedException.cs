namespace ScribeWorks.WebApi.Features.Transcription;

// Anything that fails a transcription run (K9). Reason is written for the person who sees it on the recording; Retryable says
// whether the server tries once more by itself (D15).
public sealed class TranscriptionFailedException(string reason, bool retryable) : Exception(reason)
{
    public string Reason { get; } = reason;

    public bool Retryable { get; } = retryable;
}
