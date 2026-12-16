namespace ScribeWorks.WebApi.Features.Corrections.Data;

// What a correction changed. Stored by name. Restored is a correction put back after Clean up again or Transcribe again: it is not
// the person's own correction, so the admin figures and the summary notice do not count it.
public enum CorrectionKind
{
    Misheard,
    Cleanup,
    Formatting,
    Rewrite,
    Removed,
    Undo,
    Restored,
}
