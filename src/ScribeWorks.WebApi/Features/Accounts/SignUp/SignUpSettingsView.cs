namespace ScribeWorks.WebApi.Features.Accounts.SignUp;

// GET /api/admin/sign-up (identity/sign-up-settings.json). A locked part is set by the environment and can't be changed.
public sealed record SignUpSettingsView(string Mode, IReadOnlyList<string> AllowedDomains, bool ModeLocked, bool DomainsLocked);
