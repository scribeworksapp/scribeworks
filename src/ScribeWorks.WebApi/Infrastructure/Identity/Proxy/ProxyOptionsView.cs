namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

// The proxy part of the auth options (C7). Name is what people see the proxy called, SignOutUrl is where sign-out goes after
// the session ends (null when none is set), and Refused is null, "no_identity" or "account_disabled", about this request.
public sealed record ProxyOptionsView(string Name, string? SignOutUrl, string? Refused);
