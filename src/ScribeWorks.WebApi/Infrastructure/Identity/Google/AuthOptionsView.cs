namespace ScribeWorks.WebApi.Infrastructure.Identity.Google;

// GET /api/auth/options (C1, auth-options.json): what the sign-in page offers. Google is false when sign-in isn't set up on
// this server. SignupMode is "approval" or "invite_only".
public sealed record AuthOptionsView(bool Google, string SignupMode, IReadOnlyList<string> AllowedDomains);
