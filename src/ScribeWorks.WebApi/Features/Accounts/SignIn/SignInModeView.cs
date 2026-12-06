namespace ScribeWorks.WebApi.Features.Accounts.SignIn;

// One way of signing in, in W15's "How people sign in" list. Id is "google", "proxy_token" or "proxy_header".
public sealed record SignInModeView(string Id, string Label, string Detail, bool InUse);
