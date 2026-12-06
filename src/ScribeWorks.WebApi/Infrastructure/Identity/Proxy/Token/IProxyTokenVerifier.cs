namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy.Token;

public interface IProxyTokenVerifier
{
    // Verifies the token against the issuer's keys and returns the checks signature, issuer_audience, expiry, email and name
    // (the ones after the first failure are not checked), with the identity when all of them passed.
    Task<ProxyRead> VerifyAsync(string token, ProxyKeySet keys, CancellationToken ct);
}
