namespace ScribeWorks.WebApi.Features.Summaries.Data;

// Where a recording's summary job is. A recording with no row is "none" (or notSetUp / tooShort, which are worked out when the
// card is built, never stored). A Ready summary with a job still running (a regenerate) is Queued, Detecting, Summarising or
// Combining with CurrentVersionNumber still set: the old version stays readable until the new one is ready.
public enum SummaryState
{
    Queued,
    Detecting,
    Summarising,
    Combining,
    Failed,
    Ready,

    // The provider is unreachable, refused the key or has no credit, and no fallback is allowed (D16). Retried every 5 minutes.
    Waiting,
}
