namespace ScribeWorks.AppCompat.Journeys;

public interface IJourneyRunner
{
    // `older` sets SCRIBEWORKS_JOURNEY_OLDER=1 (K5), for a server older than the file.
    Task<JourneyOutcome> RunAsync(string file, JourneyLogin login, bool older, CancellationToken ct);
}
