namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

// A path the proxy must let through untouched. Why is the server's own wording, shown on the admin's sign-in page.
public sealed record PassThroughPath(string Path, string Why);
