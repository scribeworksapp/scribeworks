using ScribeWorks.AppCompat.Journeys;

namespace ScribeWorks.AppCompat.Tests.Journeys;

// A stub server factory: nothing starts, so no Docker and no port.
public sealed class FakeJourneyServers(params string[] missingImages) : IJourneyServers
{
    private readonly List<string> _started = [];

    public IReadOnlyList<string> Started => _started;

    public int Running { get; private set; }

    public Task<IJourneyServer> UseAddressAsync(Uri address, CancellationToken ct) => Task.FromResult(Start(address.ToString()));

    public Task<IJourneyServer> StartThisCheckoutAsync(CancellationToken ct) => Task.FromResult(Start("this checkout"));

    public Task<IJourneyServer> StartImageAsync(string image, CancellationToken ct)
        => missingImages.Contains(image) ? throw new ImageNotFoundException(image) : Task.FromResult(Start("image " + image));

    private IJourneyServer Start(string name)
    {
        _started.Add(name);
        Running++;
        return new FakeJourneyServer(name, () => Running--);
    }
}
