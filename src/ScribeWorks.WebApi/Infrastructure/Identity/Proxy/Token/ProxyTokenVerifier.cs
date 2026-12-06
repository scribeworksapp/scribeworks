using Agoda.IoC.Core;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy.Header;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy.Token;

// Token mode: a proxy JWT becomes an identity only when its signature checks out against the issuer's keys, its iss is the
// configured issuer, its aud contains the configured audience when one is set, its exp has not passed (2 minutes of skew at
// most), its email_verified claim (if sent) is true, and its email claim is usable. Each step is a ProxyCheck. A failure is
// logged at Warning with the check name and a fixed reason: never the token, and never an IdentityModel exception message,
// which can quote the token.
[RegisterSingleton(For = typeof(IProxyTokenVerifier))]
public sealed class ProxyTokenVerifier(ProxySignInSettings settings, TimeProvider time, ILogger<ProxyTokenVerifier> logger)
    : IProxyTokenVerifier
{
    public static readonly TimeSpan CLOCK_SKEW = TimeSpan.FromMinutes(2);

    private const string EMAIL_VERIFIED_CLAIM = "email_verified";

    private static readonly string[] ORDER = ["signature", "issuer_audience", "expiry", "email", "name"];

    private static readonly string[] ALGORITHMS =
    [
        SecurityAlgorithms.RsaSha256, SecurityAlgorithms.RsaSha384, SecurityAlgorithms.RsaSha512,
        SecurityAlgorithms.RsaSsaPssSha256, SecurityAlgorithms.RsaSsaPssSha384, SecurityAlgorithms.RsaSsaPssSha512,
        SecurityAlgorithms.EcdsaSha256, SecurityAlgorithms.EcdsaSha384, SecurityAlgorithms.EcdsaSha512,
    ];

    private readonly JsonWebTokenHandler _handler = new() { MapInboundClaims = false };

    public async Task<ProxyRead> VerifyAsync(string token, ProxyKeySet keys, CancellationToken ct)
    {
        var signature = await _handler.ValidateTokenAsync(token, new TokenValidationParameters
        {
            ValidateIssuer = false,
            ValidateAudience = false,
            ValidateLifetime = false,
            RequireSignedTokens = true,
            ValidateIssuerSigningKey = true,
            ValidAlgorithms = ALGORITHMS,
            IssuerSigningKeys = keys.Keys,
        });
        if (!signature.IsValid || signature.SecurityToken is not JsonWebToken jwt)
        {
            return Fail("signature", "Signature doesn't match any key from the issuer");
        }
        var signatureCheck = new ProxyCheck("signature", ProxyCheckOutcome.Passed, jwt.Kid is { Length: > 0 } kid ? $"Valid · key {Prefix(kid)}…" : "Valid");

        if (IssuerAudienceFailure(jwt) is { } mismatch)
        {
            return Fail("issuer_audience", mismatch, signatureCheck);
        }
        var issuerCheck = new ProxyCheck("issuer_audience", ProxyCheckOutcome.Passed, "Both match");

        if (ExpiryFailure(jwt) is { } expired)
        {
            return Fail("expiry", expired, signatureCheck, issuerCheck);
        }
        var expiryCheck = new ProxyCheck("expiry", ProxyCheckOutcome.Passed, $"In {Span(jwt.ValidTo - time.GetUtcNow().UtcDateTime)}");

        if (jwt.TryGetPayloadValue<object>(EMAIL_VERIFIED_CLAIM, out var verified)
            && !(verified is true || (verified is string text && string.Equals(text, "true", StringComparison.OrdinalIgnoreCase))))
        {
            return Fail("email", "The issuer has not verified the email", signatureCheck, issuerCheck, expiryCheck);
        }
        if (!jwt.TryGetPayloadValue<string>(settings.EmailClaim, out var rawEmail) || string.IsNullOrWhiteSpace(rawEmail))
        {
            return Fail("email", "No email claim", signatureCheck, issuerCheck, expiryCheck);
        }
        if (ProxyEmail.Normalise(rawEmail) is not { } email)
        {
            return Fail("email", "Not a usable email", signatureCheck, issuerCheck, expiryCheck);
        }
        var emailCheck = new ProxyCheck("email", ProxyCheckOutcome.Passed, email);

        var name = jwt.TryGetPayloadValue<string>(settings.NameClaim, out var rawName) && rawName.Trim() is { Length: > 0 } trimmed ? trimmed : null;
        var nameCheck = new ProxyCheck("name", ProxyCheckOutcome.Passed, name is null ? "No name claim, the email is used" : $"\"{name}\"");
        return new ProxyRead(new ProxyIdentity(email, name), [signatureCheck, issuerCheck, expiryCheck, emailCheck, nameCheck]);
    }

    private string? IssuerAudienceFailure(JsonWebToken jwt)
    {
        if (!string.Equals(jwt.Issuer, settings.Issuer, StringComparison.Ordinal))
        {
            return $"Issuer is {(string.IsNullOrEmpty(jwt.Issuer) ? "missing" : jwt.Issuer)}, expected {settings.Issuer}";
        }
        if (settings.Audience is { } expected && !jwt.Audiences.Contains(expected, StringComparer.Ordinal))
        {
            var found = jwt.Audiences.Any() ? string.Join(", ", jwt.Audiences) : "missing";
            return $"Audience is {found}, expected {expected}";
        }
        return null;
    }

    // The clock is the TimeProvider; the validation parameters have no clock of their own, so lifetime is checked here.
    private string? ExpiryFailure(JsonWebToken jwt)
    {
        if (jwt.ValidTo == DateTime.MinValue)
        {
            return "No expiry in the token";
        }
        var now = time.GetUtcNow().UtcDateTime;
        if (jwt.ValidTo + CLOCK_SKEW < now)
        {
            return $"Token expired {Span(now - jwt.ValidTo)} ago";
        }
        return jwt.ValidFrom != DateTime.MinValue && jwt.ValidFrom - CLOCK_SKEW > now ? "Token is not valid yet" : null;
    }

    // The failing check, then everything after it as not checked.
    private ProxyRead Fail(string name, string detail, params ProxyCheck[] passed)
    {
        logger.LogWarning("Proxy sign-in refused a token: the {Check} check failed ({Detail}).", name, detail);
        var checks = passed
            .Append(new ProxyCheck(name, ProxyCheckOutcome.Failed, detail))
            .Concat(ORDER.Skip(passed.Length + 1).Select(rest => new ProxyCheck(rest, ProxyCheckOutcome.NotChecked, "Not checked")))
            .ToList();
        return new ProxyRead(null, checks);
    }

    private static string Prefix(string kid) => kid.Length <= 4 ? kid : kid[..4];

    private static string Span(TimeSpan span)
    {
        if (span < TimeSpan.FromMinutes(1))
        {
            return "under a minute";
        }
        return span.TotalHours >= 1 ? $"{(int)span.TotalHours} h {span.Minutes} m" : $"{(int)span.TotalMinutes} min";
    }
}
