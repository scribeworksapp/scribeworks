namespace ScribeWorks.WebApi.Features.Accounts.SignIn;

// A path the proxy must let through untouched, and why, in the server's own words.
public sealed record SignInPassThroughView(string Path, string Why);
