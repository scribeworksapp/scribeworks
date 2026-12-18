using ScribeWorks.AppCompat.Journeys;

namespace ScribeWorks.AppCompat.Tests.Journeys;

public sealed class FakeJourneyServer(string name, Action onDisposed) : IJourneyServer
{
    public string Name => name;

    public Uri Address => new("http://127.0.0.1:1");

    public Task<JourneyLogin> NewLoginAsync(CancellationToken ct) => Task.FromResult(new JourneyLogin(Address, "code", "verifier"));

    public ValueTask DisposeAsync()
    {
        onDisposed();
        return ValueTask.CompletedTask;
    }
}
