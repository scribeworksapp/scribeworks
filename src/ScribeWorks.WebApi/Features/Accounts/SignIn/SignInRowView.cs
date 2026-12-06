namespace ScribeWorks.WebApi.Features.Accounts.SignIn;

// One setting: its label, its value ("Not set" when there is none) and the environment variable it comes from.
public sealed record SignInRowView(string Label, string Value, string Setting);
