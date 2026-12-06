namespace ScribeWorks.WebApi.Features.Cleanup.Data;

// Where a recording's clean-up job is. A recording with no row is "none", "off" or "notSetUp"; those are worked out when the
// view is built, never stored. A Ready transcript with a new job in hand is Queued or Running with the old text still stored.
public enum CleanTranscriptState
{
    Queued,
    Running,
    Ready,
    Partial,
    Failed,
}
