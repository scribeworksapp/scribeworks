namespace ScribeWorks.WebApi.Features.Corrections;

// Corrections and splitting a line. Called by SpeakerLines inside RowsLock.
public interface ICorrectionsOnSplit
{
    // The line at Index was cut at AtChar and its second part is now line NewIndex. Changes tracked entities only and never saves:
    // the caller's one save writes them.
    Task MoveAsync(Guid recordingId, int index, int newIndex, int atChar);
}
