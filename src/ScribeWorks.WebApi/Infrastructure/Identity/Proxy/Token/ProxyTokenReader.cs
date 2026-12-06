using System.Globalization;
using System.Text;
using Agoda.IoC.Core;
using Microsoft.IdentityModel.JsonWebTokens;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy.Token;

// Token mode's reader: takes the proxy's token from the configured header (an optional "Bearer " prefix is dropped), fetches
// the issuer's keys and has the verifier check it. Checks, in order: header, signature, issuer_audience, expiry, email,
// name. Nothing is fetched for a request without a well-formed token.
[RegisterSingleton(For = typeof(IProxyTokenReader))]
public sealed class ProxyTokenReader(
    ProxySignInSettings settings,
    IProxyKeySource keySource,
    IProxyTokenVerifier verifier,
    ILogger<ProxyTokenReader> logger) : IProxyTokenReader
{
    private const string BEARER_PREFIX = "Bearer ";

    private static readonly string[] AFTER_HEADER = ["signature", "issuer_audience", "expiry", "email", "name"];

    public async Task<ProxyRead> ReadAsync(HttpRequest request, CancellationToken ct)
    {
        var headerName = settings.TokenHeader!;
        var values = request.Headers[headerName];
        if (values.Count == 0)
        {
            return Stop(new ProxyCheck("header", ProxyCheckOutcome.Failed, "Not in the request"));
        }
        if (values.Count > 1 || values[0]?.Trim() is not { Length: > 0 } value)
        {
            logger.LogWarning("Proxy sign-in ignored the {Header} header: it was blank or sent more than once.", headerName);
            return Stop(new ProxyCheck("header", ProxyCheckOutcome.Failed, values.Count > 1 ? "Sent twice" : "Blank"));
        }
        var header = new ProxyCheck(
            "header", ProxyCheckOutcome.Passed, $"{headerName} · {Encoding.UTF8.GetByteCount(value).ToString("N0", CultureInfo.InvariantCulture)} bytes");

        var token = value.StartsWith(BEARER_PREFIX, StringComparison.OrdinalIgnoreCase) ? value[BEARER_PREFIX.Length..].Trim() : value;
        if (!TryKeyId(token, out var keyId))
        {
            logger.LogWarning("Proxy sign-in refused the {Header} header: it is not a token.", headerName);
            return Stop(header, new ProxyCheck("signature", ProxyCheckOutcome.Failed, "Not a signed token"));
        }

        var keys = await keySource.GetAsync(keyId, ct);
        if (keys is null)
        {
            logger.LogWarning("Proxy sign-in could not check a token: the issuer's key set is unreachable.");
            return Stop(header, new ProxyCheck("signature", ProxyCheckOutcome.Failed, "Issuer's key set unreachable"));
        }

        var verified = await verifier.VerifyAsync(token, keys, ct);
        return new ProxyRead(verified.Identity, [header, .. verified.Checks]);
    }

    // The checks so far, then the rest as not checked.
    private static ProxyRead Stop(params ProxyCheck[] done)
    {
        var rest = new[] { "header" }.Concat(AFTER_HEADER).Skip(done.Length)
            .Select(name => new ProxyCheck(name, ProxyCheckOutcome.NotChecked, "Not checked"));
        return new ProxyRead(null, [.. done, .. rest]);
    }

    private static bool TryKeyId(string token, out string? keyId)
    {
        try
        {
            keyId = new JsonWebToken(token).Kid;
            return true;
        }
        catch (ArgumentException)
        {
            keyId = null;
            return false;
        }
    }
}
