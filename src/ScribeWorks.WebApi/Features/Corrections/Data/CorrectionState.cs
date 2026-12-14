namespace ScribeWorks.WebApi.Features.Corrections.Data;

// Where a correction stands. Stored by name. Applied turns into Undone when someone undoes it, or Detached when Transcribe again
// deletes the line it was made on and the words do not turn up again.
public enum CorrectionState
{
    Applied,
    Undone,
    Detached,
}
