namespace ScribeWorks.AppCompat.Journeys;

// A server a journey can run against. Starting one is the factory's job; whoever started it disposes it, which stops and removes it.
public interface IJourneyServer : IAsyncDisposable
{
    // Says which server it was in the output: "this checkout", "image ghcr.io/owner/repo:latest" or the address.
    string Name { get; }

    Uri Address { get; }

    // Signs in the first time, then asks for a sign-in code. The password sign-in limit is per address, so a run signs in once. Each code is one exchange for ExchangeLimiter.
    Task<JourneyLogin> NewLoginAsync(CancellationToken ct);
}
