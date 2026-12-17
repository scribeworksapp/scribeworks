namespace ScribeWorks.AppCompat.Journeys;

public sealed record JourneyStep(string Name, bool Ok, string? Detail, IReadOnlyList<JourneyCall> Calls)
{
    // K5: against an older server a step may pass through its olderServer check, and says so in its detail.
    public bool PassedThroughOlderServer => Ok && Detail == JourneyReport.OLDER_SERVER_DETAIL;
}
