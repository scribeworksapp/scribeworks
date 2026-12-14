using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Corrections;

[RegisterPerRequest(For = typeof(ICorrectionsOnSplit))]
public sealed class CorrectionsOnSplit : ICorrectionsOnSplit
{
    public Task MoveAsync(Guid recordingId, int index, int newIndex, int atChar)
    {
#pragma warning disable S1135
        // TODO: move the corrections on the second part of the line to the new line.
#pragma warning restore S1135
        return Task.CompletedTask;
    }
}
