namespace ScribeWorks.WebApi.Features.Cleanup.Data;

// Why the job in hand was queued.
public enum CleanTranscriptReason
{
    Upload,
    Requested,
    VocabularyChange,
}
