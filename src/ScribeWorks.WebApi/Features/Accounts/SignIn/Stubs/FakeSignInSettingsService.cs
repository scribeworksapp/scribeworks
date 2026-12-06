using Agoda.IoC.Core;

#pragma warning disable S1135 // a stub that says what replaces it
namespace ScribeWorks.WebApi.Features.Accounts.SignIn.Stubs;

// TODO: returns the golden values (sign-in-settings.json, sign-in-check.json); the real service built from the sign-in
// settings and the proxy readers replaces this class.
[RegisterPerRequest(For = typeof(ISignInSettingsService))]
public sealed class FakeSignInSettingsService : ISignInSettingsService
{
    public Task<SignInSettingsView> GetAsync(CancellationToken ct) => Task.FromResult(new SignInSettingsView(
        "proxy_token",
        [
            new("google", "Google", "Off. No client id set.", false),
            new("proxy_token", "Proxy · token", "A signed token, checked on every request.", true),
            new("proxy_header", "Proxy · header", "A plain email header from a trusted address.", false),
        ],
        null,
        new SignInProxyView(
            "Acme sign-in",
            [
                new("Name shown to people", "Acme sign-in", "SCRIBEWORKS_AUTH_PROXY_NAME"),
                new("Token header", "X-Forwarded-Access-Token", "SCRIBEWORKS_AUTH_PROXY_TOKEN_HEADER"),
                new("Issuer", "https://login.acme.example", "SCRIBEWORKS_AUTH_PROXY_TOKEN_ISSUER"),
                new("Audience", "scribeworks-prod", "SCRIBEWORKS_AUTH_PROXY_TOKEN_AUDIENCE"),
                new("Email / name claims", "email · name", "SCRIBEWORKS_AUTH_PROXY_EMAIL_CLAIM"),
                new("Trusted proxies", "10.0.4.0/24, 127.0.0.1", "SCRIBEWORKS_TRUSTED_PROXIES"),
                new("Sign-out page", "https://login.acme.example/logout", "SCRIBEWORKS_AUTH_PROXY_SIGN_OUT_URL"),
            ],
            "Approved on first visit"),
        new SignInFirstAdminView("joel@acme.example", "joel@acme.example (done)"),
        [
            new("/api/app/", "The phone: uploads, reads, live updates and the sign-in code exchange, each with the phone's own key"),
            new("/mcp", "AI agents, with their own OAuth tokens"),
        ]));

    public Task<SignInCheckView> CheckAsync(HttpRequest request, CancellationToken ct) => Task.FromResult(new SignInCheckView(
        "172.18.0.1 · not in 10.0.4.0/24, 127.0.0.1",
        false,
        [
            new("peer", "Came from", "failed", "172.18.0.1 · not in 10.0.4.0/24, 127.0.0.1"),
            new("header", "Email header", "not_checked", "X-Forwarded-Email · present, ignored"),
            new("email", "Email", "not_checked", "Not checked"),
            new("name", "Name header", "not_checked", "X-Forwarded-User · present, ignored"),
        ],
        new SignInProblemView(
            "The email header came from an address that isn't trusted",
            "ScribeWorks ignored it. Add the proxy's address to SCRIBEWORKS_TRUSTED_PROXIES, or stop other machines reaching ScribeWorks directly."),
        "Your existing session (cookie), so this page still loads"));
}
