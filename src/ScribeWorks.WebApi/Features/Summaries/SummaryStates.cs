namespace ScribeWorks.WebApi.Features.Summaries;

/// <summary>The values of SummaryCardView.State, as they appear in JSON.</summary>
public static class SummaryStates
{
    public const string None = "none";
    public const string NotSetUp = "notSetUp";
    public const string TooShort = "tooShort";
    public const string Queued = "queued";
    public const string Detecting = "detecting";
    public const string Summarising = "summarising";
    public const string Combining = "combining";
    public const string Waiting = "waiting";
    public const string Failed = "failed";
    public const string Ready = "ready";
}
