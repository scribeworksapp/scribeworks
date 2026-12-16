namespace ScribeWorks.AppCompat.Journeys;

// What the servers share: the account and signing in once.
public abstract class JourneyServer(string name, Uri address, string email, string password) : IJourneyServer
{
    private AccountSession? _session;

    public string Name => name;

    public Uri Address => address;

    public async Task<JourneyLogin> NewLoginAsync(CancellationToken ct)
    {
        _session ??= await AccountSession.SignInAsync(address, email, password, ct);
        return await _session.NewLoginAsync(ct);
    }

    public async ValueTask DisposeAsync()
    {
        _session?.Dispose();
        await StopAsync();
        GC.SuppressFinalize(this);
    }

    protected abstract ValueTask StopAsync();
}
