using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Corrections;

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
