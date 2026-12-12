namespace ScribeWorks.WebApi.Features.Accounts.SignUp;

// PUT /api/admin/sign-up (identity/sign-up-settings-request.json). Mode is "approval" or "invite_only".
public sealed record SignUpSettingsRequest(string? Mode, IReadOnlyList<string>? AllowedDomains);
