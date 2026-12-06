namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

// One step of reading the proxy's identity, in plain English for the admin's Check headers page. Detail never holds a token,
// a signature or a header value other than the email and name. Names, in order: peer, header, signature, issuer_audience,
// expiry, email, name.
public sealed record ProxyCheck(string Name, ProxyCheckOutcome Outcome, string Detail);
