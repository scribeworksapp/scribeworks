namespace ScribeWorks.WebApi.Features.Accounts.SignIn;

// Google's settings in Google mode. Never the secret.
public sealed record SignInGoogleView(string ClientId, string SignupMode, IReadOnlyList<string> AllowedDomains);
