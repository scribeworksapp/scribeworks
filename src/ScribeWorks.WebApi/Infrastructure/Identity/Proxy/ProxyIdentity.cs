namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

// Who the proxy says this request is from. Email is trimmed and lower-cased.
public sealed record ProxyIdentity(string Email, string? Name);
