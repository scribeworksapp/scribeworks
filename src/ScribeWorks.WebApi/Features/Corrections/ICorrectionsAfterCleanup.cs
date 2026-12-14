namespace ScribeWorks.WebApi.Features.Corrections;

// Corrections and Clean up again. Called by CleanupJobRunner inside RowsLock and its transaction, so it never takes RowsLock.
public interface ICorrectionsAfterCleanup
{
    // After the clean rows are saved: puts back a correction whose words came back wrong (D20). Null indexes mean the whole recording.
    Task ApplyAsync(Guid recordingId, int? fromIndex, int? toIndex);
}
