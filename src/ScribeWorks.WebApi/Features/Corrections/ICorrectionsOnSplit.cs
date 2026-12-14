namespace ScribeWorks.WebApi.Features.Corrections;

// Corrections and splitting a line. Called by SpeakerLines inside RowsLock.
public interface ICorrectionsOnSplit
{
    // cleanShift is where the second part starts in the clean line as it was before the cut; null when the line has no clean text or
    // the clean text could not be cut where the raw text was (a moved row then loses its clean position).
    // The line at Index was cut at AtChar and its second part is now line NewIndex. Changes tracked entities only and never saves:
    // the caller's one save writes them.
    Task MoveAsync(Guid recordingId, int index, int newIndex, int atChar, int? cleanShift);
}
