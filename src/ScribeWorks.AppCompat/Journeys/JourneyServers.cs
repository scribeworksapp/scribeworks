namespace ScribeWorks.AppCompat.Journeys;

public sealed class JourneyServers(TimeProvider clock, JourneySettings settings) : IJourneyServers
{
    public Task<IJourneyServer> UseAddressAsync(Uri address, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(settings.AccountEmail) || string.IsNullOrEmpty(settings.AccountPassword))
        {
            throw new JourneyServerException($"To use {address}, set SCRIBEWORKS_TEST_USER_EMAIL and SCRIBEWORKS_TEST_USER_PASSWORD to the account that server was started with.");
        }

        return Task.FromResult<IJourneyServer>(new GivenServer(address, settings.AccountEmail, settings.AccountPassword));
    }

    public async Task<IJourneyServer> StartThisCheckoutAsync(CancellationToken ct)
        => await CheckoutServer.StartAsync(clock, ct);

    public async Task<IJourneyServer> StartImageAsync(string image, CancellationToken ct)
        => await DockerServer.StartAsync(image, clock, ct);
}
