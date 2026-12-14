using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Corrections;

// Corrections and splitting a line. Called by SpeakerLines inside RowsLock.
public interface ICorrectionsOnSplit
{
    // The line at Index was cut at AtChar and its second part is now line NewIndex. Changes tracked entities only and never saves:
    // the caller's one save writes them.
    Task MoveAsync(Guid recordingId, int index, int newIndex, int atChar);
}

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
