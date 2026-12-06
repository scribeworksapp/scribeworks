namespace ScribeWorks.WebApi.Features.Accounts.SignIn;

// One check, mapped one to one from ProxyCheck. Outcome is "passed", "failed" or "not_checked".
public sealed record SignInCheckRowView(string Name, string Label, string Outcome, string Detail);
