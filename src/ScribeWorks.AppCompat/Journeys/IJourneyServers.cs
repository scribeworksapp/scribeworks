namespace ScribeWorks.AppCompat.Journeys;

public interface IJourneyServers
{
    // A server that is already running. Its account comes from SCRIBEWORKS_TEST_USER_EMAIL and SCRIBEWORKS_TEST_USER_PASSWORD.
    Task<IJourneyServer> UseAddressAsync(Uri address, CancellationToken ct);

    // This checkout's server, started from AppCompat's own output folder on a free port with its data in a temporary folder.
    Task<IJourneyServer> StartThisCheckoutAsync(CancellationToken ct);

    // A Docker image on a free port. Throws ImageNotFoundException when the registry has no such image, and
    // JourneyServerException when it could not be started even after pulling it three times.
    Task<IJourneyServer> StartImageAsync(string image, CancellationToken ct);
}
