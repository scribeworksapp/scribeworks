using Agoda.IoC.Core;
using ScribeWorks.WebApi.Infrastructure.Identity.Google;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

// Sign-in through an identity proxy, from the SCRIBEWORKS_AUTH_PROXY_* settings. Proxy sign-in is on when one of the two
// identity settings is present, the token header (a signed JWT, recommended) or the email header (plain-header mode). With
// neither, Mode is Off and every other setting is ignored. The constructor throws InvalidOperationException naming the
// setting at fault, which fails startup when Program.cs resolves this singleton before migrations.
[RegisterSingleton]
public sealed class ProxySignInSettings
{
    public const string TOKEN_HEADER_KEY = "SCRIBEWORKS_AUTH_PROXY_TOKEN_HEADER";

    public const string ISSUER_KEY = "SCRIBEWORKS_AUTH_PROXY_TOKEN_ISSUER";

    public const string JWKS_URL_KEY = "SCRIBEWORKS_AUTH_PROXY_TOKEN_JWKS_URL";

    public const string AUDIENCE_KEY = "SCRIBEWORKS_AUTH_PROXY_TOKEN_AUDIENCE";

    public const string EMAIL_CLAIM_KEY = "SCRIBEWORKS_AUTH_PROXY_EMAIL_CLAIM";

    public const string NAME_CLAIM_KEY = "SCRIBEWORKS_AUTH_PROXY_NAME_CLAIM";

    public const string EMAIL_HEADER_KEY = "SCRIBEWORKS_AUTH_PROXY_EMAIL_HEADER";

    public const string NAME_HEADER_KEY = "SCRIBEWORKS_AUTH_PROXY_NAME_HEADER";

    public const string SIGN_OUT_URL_KEY = "SCRIBEWORKS_AUTH_PROXY_SIGN_OUT_URL";

    public const string NAME_KEY = "SCRIBEWORKS_AUTH_PROXY_NAME";

    public const string REQUIRE_APPROVAL_KEY = "SCRIBEWORKS_AUTH_PROXY_REQUIRE_APPROVAL";

    public const string DEFAULT_NAME = "Company sign-in";

    public const string DEFAULT_EMAIL_CLAIM = "email";

    public const string DEFAULT_NAME_CLAIM = "name";

    private static readonly string[] LOOPBACK_HOSTS = ["127.0.0.1", "[::1]", "localhost"];

    public ProxySignInSettings(IConfiguration configuration)
    {
        var parsed = Parse(configuration);
        Mode = parsed.Mode;
        TokenHeader = parsed.TokenHeader;
        Issuer = parsed.Issuer;
        JwksUrl = parsed.JwksUrl;
        Audience = parsed.Audience;
        EmailClaim = parsed.EmailClaim;
        NameClaim = parsed.NameClaim;
        EmailHeader = parsed.EmailHeader;
        NameHeader = parsed.NameHeader;
        SignOutUrl = parsed.SignOutUrl;
        Name = parsed.Name;
        RequireApproval = parsed.RequireApproval;
    }

    private ProxySignInSettings(
        ProxySignInMode mode,
        string? tokenHeader,
        string? issuer,
        string? jwksUrl,
        string? audience,
        string emailClaim,
        string nameClaim,
        string? emailHeader,
        string? nameHeader,
        string? signOutUrl,
        string name = DEFAULT_NAME,
        bool requireApproval = false)
    {
        Mode = mode;
        TokenHeader = tokenHeader;
        Issuer = issuer;
        JwksUrl = jwksUrl;
        Audience = audience;
        EmailClaim = emailClaim;
        NameClaim = nameClaim;
        EmailHeader = emailHeader;
        NameHeader = nameHeader;
        SignOutUrl = signOutUrl;
        Name = name;
        RequireApproval = requireApproval;
    }

    public ProxySignInMode Mode { get; }

    public string? TokenHeader { get; }

    public string? Issuer { get; }

    public string? JwksUrl { get; }

    public string? Audience { get; }

    public string EmailClaim { get; }

    public string NameClaim { get; }

    public string? EmailHeader { get; }

    public string? NameHeader { get; }

    public string? SignOutUrl { get; }

    // What people see the proxy called, and whether a new person waits for approval (default: approved on first visit).
    public string Name { get; }

    public bool RequireApproval { get; }

    public bool IsConfigured => Mode != ProxySignInMode.Off;

    public static ProxySignInSettings Parse(IConfiguration configuration)
    {
        var tokenHeader = Read(configuration, TOKEN_HEADER_KEY);
        var emailHeader = Read(configuration, EMAIL_HEADER_KEY);
        if (tokenHeader is not null && emailHeader is not null)
        {
            throw new InvalidOperationException(
                $"{TOKEN_HEADER_KEY} and {EMAIL_HEADER_KEY} are both set: say who the user is one way, so set only one of them.");
        }
        if (tokenHeader is null && emailHeader is null)
        {
            return Off();
        }
        var googleClientId = Read(configuration, GoogleSignInSettings.CLIENT_ID_KEY);
        var googleClientSecret = Read(configuration, GoogleSignInSettings.CLIENT_SECRET_KEY);
        if (googleClientId is not null || googleClientSecret is not null)
        {
            var proxyKey = tokenHeader is not null ? TOKEN_HEADER_KEY : EMAIL_HEADER_KEY;
            throw new InvalidOperationException(
                $"{proxyKey} is set while sign-in with Google is configured ({GoogleSignInSettings.CLIENT_ID_KEY} or {GoogleSignInSettings.CLIENT_SECRET_KEY}): use one or the other.");
        }
        var signOutUrl = Read(configuration, SIGN_OUT_URL_KEY);
        if (signOutUrl is not null && !IsSignOutUrl(signOutUrl))
        {
            throw new InvalidOperationException(
                $"{SIGN_OUT_URL_KEY} is neither a path starting with a single / nor an absolute http(s) URL without credentials.");
        }
        var name = Read(configuration, NAME_KEY) ?? DEFAULT_NAME;
        var requireApproval = ReadBool(configuration, REQUIRE_APPROVAL_KEY);
        if (tokenHeader is not null)
        {
            var issuer = Read(configuration, ISSUER_KEY)
                         ?? throw new InvalidOperationException($"{ISSUER_KEY} is required when {TOKEN_HEADER_KEY} is set.");
            RequireKeyUrl(ISSUER_KEY, issuer);
            var jwksUrl = Read(configuration, JWKS_URL_KEY);
            if (jwksUrl is not null)
            {
                RequireKeyUrl(JWKS_URL_KEY, jwksUrl);
            }
            return new ProxySignInSettings(
                ProxySignInMode.Token, tokenHeader, issuer, jwksUrl, Read(configuration, AUDIENCE_KEY),
                Read(configuration, EMAIL_CLAIM_KEY) ?? DEFAULT_EMAIL_CLAIM, Read(configuration, NAME_CLAIM_KEY) ?? DEFAULT_NAME_CLAIM,
                null, null, signOutUrl, name, requireApproval);
        }
        return new ProxySignInSettings(
            ProxySignInMode.Header, null, null, null, null, DEFAULT_EMAIL_CLAIM, DEFAULT_NAME_CLAIM,
            emailHeader, Read(configuration, NAME_HEADER_KEY), signOutUrl, name, requireApproval);
    }

    private static ProxySignInSettings Off() =>
        new(ProxySignInMode.Off, null, null, null, null, DEFAULT_EMAIL_CLAIM, DEFAULT_NAME_CLAIM, null, null, null);

    // The issuer and the JWKS URL (configured or discovered): absolute https, or http to the loopback host only, and
    // never with user:password@ in it, which the startup log would otherwise print.
    public static bool IsKeyUrl(string value)
        => Uri.TryCreate(value, UriKind.Absolute, out var uri)
           && uri.UserInfo.Length == 0
           && (uri.Scheme == Uri.UriSchemeHttps
               || (uri.Scheme == Uri.UriSchemeHttp && LOOPBACK_HOSTS.Contains(uri.Host, StringComparer.OrdinalIgnoreCase)));

    private static void RequireKeyUrl(string key, string value)
    {
        if (!IsKeyUrl(value))
        {
            throw new InvalidOperationException(
                $"{key} is not an absolute https URL without credentials (plain http is allowed only to 127.0.0.1, [::1] or localhost).");
        }
    }

    // A path on this host (a single leading /, never //host, nor a backslash), or an absolute http(s) URL without
    // credentials. The messages never echo the value, which could carry credentials.
    private static bool IsSignOutUrl(string value)
        => value.StartsWith('/') && !value.StartsWith("//", StringComparison.Ordinal) && !value.Contains('\\')
           || Uri.TryCreate(value, UriKind.Absolute, out var uri) && uri.UserInfo.Length == 0
              && (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp);

    // true or false; anything else stops startup, naming the key and never the value.
    private static bool ReadBool(IConfiguration configuration, string key)
    {
        if (Read(configuration, key) is not { } value)
        {
            return false;
        }
        return bool.TryParse(value, out var flag) ? flag : throw new InvalidOperationException($"{key} must be true or false.");
    }

    private static string? Read(IConfiguration configuration, string key)
        => configuration[key]?.Trim() is { Length: > 0 } value ? value : null;
}