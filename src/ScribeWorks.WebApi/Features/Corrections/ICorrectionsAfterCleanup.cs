using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Corrections;

// Corrections and Clean up again. Called by CleanupJobRunner inside RowsLock and its transaction, so it never takes RowsLock.
public interface ICorrectionsAfterCleanup
{
    // After the clean rows are saved: puts back a correction whose words came back wrong (D20). Null indexes mean the whole recording.
    Task ApplyAsync(Guid recordingId, int? fromIndex, int? toIndex);
}

[RegisterPerRequest(For = typeof(ICorrectionsAfterCleanup))]
public sealed class CorrectionsAfterCleanup : ICorrectionsAfterCleanup
{
    public Task ApplyAsync(Guid recordingId, int? fromIndex, int? toIndex)
    {
#pragma warning disable S1135
        // TODO: put corrections back on the clean lines.
#pragma warning restore S1135
        return Task.CompletedTask;
    }
}
