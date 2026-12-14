using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Corrections;

// Corrections and Transcribe again. Called by TranscriptReplace inside RowsLock and its transaction, so it never takes RowsLock.
public interface ICorrectionsAroundReplace
{
    // Before the old lines are deleted: keeps the old text of the corrected lines (D14).
    Task BeforeAsync(Guid recordingId);

    // After the new lines are saved: puts a correction back when the same words turn up at the same time (D5). RunId is the new run.
    Task AfterAsync(Guid recordingId, Guid runId);
}

[RegisterPerRequest(For = typeof(ICorrectionsAroundReplace))]
public sealed class CorrectionsAroundReplace : ICorrectionsAroundReplace
{
    public Task BeforeAsync(Guid recordingId)
    {
#pragma warning disable S1135
        // TODO: write LineSnapshot on the corrected lines.
#pragma warning restore S1135
        return Task.CompletedTask;
    }

    public Task AfterAsync(Guid recordingId, Guid runId)
    {
#pragma warning disable S1135
        // TODO: restore the corrections that still fit, and detach the rest.
#pragma warning restore S1135
        return Task.CompletedTask;
    }
}
