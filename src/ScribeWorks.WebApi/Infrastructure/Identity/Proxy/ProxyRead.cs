namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

// What reading a request found: an identity or none, and the checks that led there.
public sealed record ProxyRead(ProxyIdentity? Identity, IReadOnlyList<ProxyCheck> Checks);
