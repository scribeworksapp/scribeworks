using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Accounts.SignUp;

// PUT /api/admin/sign-up (identity/sign-up-settings-request.json). Mode is "approval" or "invite_only".
public sealed record SignUpSettingsRequest([param: PhoneValues("approval", "invite_only")] string? Mode, IReadOnlyList<string>? AllowedDomains);
