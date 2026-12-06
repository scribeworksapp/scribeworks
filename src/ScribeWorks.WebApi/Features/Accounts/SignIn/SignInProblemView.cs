namespace ScribeWorks.WebApi.Features.Accounts.SignIn;

// W16's sentence for the first failed check.
public sealed record SignInProblemView(string Title, string Advice);
