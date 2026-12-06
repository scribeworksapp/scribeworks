namespace ScribeWorks.WebApi.Features.Cleanup;

/// <summary>Why a clean-up job exists. AfterUpload: a recording was just created. Requested: someone pressed Clean up, picked a mode or retried. VocabularyChange: someone added a word and chose to clean this recording up again.</summary>
public enum CleanupJobReason
{
    AfterUpload,
    Requested,
    VocabularyChange,
}
