namespace ScribeWorks.WebApi.Features.Accounts.Admin;

// The sign-up settings as the People page shows them (C3). Mode is "approval" or "invite_only".
public sealed record SignUpView(string Mode, IReadOnlyList<string> AllowedDomains);
