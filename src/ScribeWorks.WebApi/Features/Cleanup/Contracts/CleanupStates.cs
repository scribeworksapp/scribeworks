namespace ScribeWorks.WebApi.Features.Cleanup.Contracts;

/// <summary>The values of CleanupView.State, as they appear in JSON.</summary>
public static class CleanupStates
{
    public const string None = "none";
    public const string Off = "off";
    public const string NotSetUp = "notSetUp";
    public const string Queued = "queued";
    public const string Running = "running";
    public const string Waiting = "waiting";
    public const string Ready = "ready";
    public const string Partial = "partial";
    public const string Failed = "failed";
}
