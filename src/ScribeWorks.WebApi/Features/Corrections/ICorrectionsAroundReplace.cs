namespace ScribeWorks.WebApi.Features.Corrections;

// Corrections and Transcribe again. Called by TranscriptReplace inside RowsLock and its transaction, so it never takes RowsLock.
public interface ICorrectionsAroundReplace
{
    // Before the old lines are deleted: keeps the old text of the corrected lines (D14).
    Task BeforeAsync(Guid recordingId);

    // After the new lines are saved: puts a correction back when the same words turn up at the same time (D5). RunId is the new run.
    Task AfterAsync(Guid recordingId, Guid runId);
}
