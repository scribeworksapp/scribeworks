namespace ScribeWorks.WebApi.Features.Accounts.SignIn;

// What the admin's Settings › Sign-in page shows (C8).
public interface ISignInSettingsService
{
    Task<SignInSettingsView> GetAsync(CancellationToken ct);

    // What this request carried: the peer, the proxy's headers and what the readers made of them.
    Task<SignInCheckView> CheckAsync(HttpRequest request, CancellationToken ct);
}
