namespace ScribeWorks.AppCompat.Journeys;

// What one run of a journey file came to: a report, or the reason there isn't one (the check could not run).
public sealed record JourneyOutcome(JourneyReport? Report, string? Problem)
{
    public static JourneyOutcome Ran(JourneyReport report) => new(report, null);

    public static JourneyOutcome CouldNotRun(string problem) => new(null, problem);
}
