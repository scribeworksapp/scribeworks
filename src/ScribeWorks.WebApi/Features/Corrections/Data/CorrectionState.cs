namespace ScribeWorks.WebApi.Features.Corrections.Data;

// Where a correction stands. Stored by name. Applied turns into Undone when someone undoes it, or Detached when Transcribe again
// deletes the line it was made on and the words do not turn up again. Cut is written only when a split cuts across the span: the
// words now sit on two lines, so the row stays with the first half and is never undone.
public enum CorrectionState
{
    Applied,
    Undone,
    Detached,
    Cut,
}
