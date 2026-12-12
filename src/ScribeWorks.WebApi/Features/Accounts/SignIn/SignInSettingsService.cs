using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts.SignUp;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Identity.Google;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

namespace ScribeWorks.WebApi.Features.Accounts.SignIn;

// Settings › Sign-in (C8), made from the sign-in settings and, for the check, from what the proxy readers make of the request.
[RegisterPerRequest(For = typeof(ISignInSettingsService))]
public sealed class SignInSettingsService(
    ProxySignInSettings proxy,
    GoogleSignInSettings google,
    SignUpSettings signUp,
    TrustedPeer trustedPeer,
    IProxyIdentityReader reader,
    IConfiguration configuration,
    ICurrentUser currentUser,
    AppDbContext db) : ISignInSettingsService
{
    private const string NOT_SET = "Not set";

    private const string SESSION_SIGN_IN = "Your existing session (cookie), so this page still loads";

    private const string PROXY_SIGN_IN = "Your proxy sign-in";

    public async Task<SignInSettingsView> GetAsync(CancellationToken ct)
    {
        var mode = ModeId();
        var state = await signUp.GetAsync();
        return new SignInSettingsView(
            mode,
            [
                new("google", "Google", google.IsConfigured ? "On. People sign in with their Google account." : "Off. No client id set.", mode == "google"),
                new("proxy_token", "Proxy · token", "A signed token, checked on every request.", mode == "proxy_token"),
                new("proxy_header", "Proxy · header", "A plain email header from a trusted address.", mode == "proxy_header"),
            ],
            mode == "google" ? new SignInGoogleView(google.ClientId!, state.Mode, state.AllowedDomains) : null,
            proxy.IsConfigured ? ProxyView() : null,
            await FirstAdminAsync(ct),
            [.. ProxyPassThroughPaths.All.Select(entry => new SignInPassThroughView(entry.Path, entry.Why))]);
    }

    public async Task<SignInCheckView> CheckAsync(HttpRequest request, CancellationToken ct)
    {
        var peer = request.HttpContext.Features.Get<IProxyPeer>()?.RemoteAddress;
        var trusted = trustedPeer.IsTrusted(peer);
        var cameFrom = DescribePeer(peer, trusted);
        if (!proxy.IsConfigured)
        {
            return new SignInCheckView(cameFrom, trusted, [], SignInProblems.NotAProxy(), SESSION_SIGN_IN);
        }
        var read = await reader.ReadAsync(request, ct);
        var failed = read.Checks.FirstOrDefault(check => check.Outcome == ProxyCheckOutcome.Failed);
        return new SignInCheckView(
            cameFrom,
            trusted,
            [.. read.Checks.Select(check => new SignInCheckRowView(check.Name, LabelOf(check.Name), OutcomeOf(check.Outcome), check.Detail))],
            failed is null ? null : SignInProblems.For(failed, proxy),
            await SignedInByAsync(read.Identity, ct));
    }

    private string DescribePeer(System.Net.IPAddress? peer, bool trusted)
    {
        if (peer is null)
        {
            return "Unknown address";
        }
        var address = peer.IsIPv4MappedToIPv6 ? peer.MapToIPv4() : peer;
        var verdict = trusted ? "a trusted proxy" : $"not in {TrustedList()}";
        return $"{address} · {verdict}";
    }

    private string ModeId() => proxy.Mode switch
    {
        ProxySignInMode.Token => "proxy_token",
        ProxySignInMode.Header => "proxy_header",
        _ => google.IsConfigured ? "google" : "off",
    };

    private SignInProxyView ProxyView()
    {
        var tokenMode = proxy.Mode == ProxySignInMode.Token;
        List<SignInRowView> rows = [new("Name shown to people", proxy.Name, ProxySignInSettings.NAME_KEY)];
        if (tokenMode)
        {
            rows.Add(new("Token header", proxy.TokenHeader ?? NOT_SET, ProxySignInSettings.TOKEN_HEADER_KEY));
            rows.Add(new("Issuer", proxy.Issuer ?? NOT_SET, ProxySignInSettings.ISSUER_KEY));
            rows.Add(new("Audience", proxy.Audience ?? NOT_SET, ProxySignInSettings.AUDIENCE_KEY));
            rows.Add(new("Email / name claims", $"{proxy.EmailClaim} · {proxy.NameClaim}", ProxySignInSettings.EMAIL_CLAIM_KEY));
        }
        else
        {
            rows.Add(new("Email header", proxy.EmailHeader ?? NOT_SET, ProxySignInSettings.EMAIL_HEADER_KEY));
            rows.Add(new("Name header", proxy.NameHeader ?? NOT_SET, ProxySignInSettings.NAME_HEADER_KEY));
        }
        rows.Add(new("Trusted proxies", Trusted().Count == 0 ? NOT_SET : string.Join(", ", Trusted()), TrustedProxiesSetup.CONFIG_KEY));
        rows.Add(new("Sign-out page", proxy.SignOutUrl ?? NOT_SET, ProxySignInSettings.SIGN_OUT_URL_KEY));
        return new SignInProxyView(
            proxy.Name,
            rows,
            proxy.RequireApproval ? "Wait for an admin to approve them" : "Approved on first visit");
    }

    private async Task<SignInFirstAdminView?> FirstAdminAsync(CancellationToken ct)
    {
        var email = configuration[UserAccounts.ADMIN_EMAIL_SETTING]?.Trim();
        if (string.IsNullOrEmpty(email))
        {
            return null;
        }
        var done = await db.Users.AnyAsync(user => user.IsAdmin && user.State == UserState.Approved, ct);
        return new SignInFirstAdminView(email, done ? $"{email} (done)" : $"{email} (waiting for their first sign-in)");
    }

    private async Task<string> SignedInByAsync(ProxyIdentity? identity, CancellationToken ct)
    {
        if (identity is null || currentUser.Id is not { } id)
        {
            return SESSION_SIGN_IN;
        }
        var email = await db.Users.Where(user => user.Id == id).Select(user => user.Email).SingleOrDefaultAsync(ct);
        return string.Equals(email, identity.Email, StringComparison.OrdinalIgnoreCase) ? PROXY_SIGN_IN : SESSION_SIGN_IN;
    }

    private List<string> Trusted()
        => [.. (configuration[TrustedProxiesSetup.CONFIG_KEY] ?? string.Empty).Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)];

    private string TrustedList() => string.Join(", ", [.. Trusted(), "loopback"]);

    private string LabelOf(string name) => name switch
    {
        "peer" => "Came from",
        "header" => proxy.Mode == ProxySignInMode.Token ? "Token header" : "Email header",
        "signature" => "Signature",
        "issuer_audience" => "Issuer and audience",
        "expiry" => "Expiry",
        "email" => "Email",
        "name" => proxy.Mode == ProxySignInMode.Token ? "Name" : "Name header",
        _ => name,
    };

    private static string OutcomeOf(ProxyCheckOutcome outcome) => outcome switch
    {
        ProxyCheckOutcome.Passed => "passed",
        ProxyCheckOutcome.Failed => "failed",
        _ => "not_checked",
    };
}
