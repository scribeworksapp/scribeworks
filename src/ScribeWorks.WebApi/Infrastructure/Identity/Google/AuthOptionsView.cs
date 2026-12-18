using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Google;

// GET /api/auth/options (C7, auth-options.json): what the sign-in page offers. Google is false when sign-in isn't set up on
// this server. SignupMode is "approval" or "invite_only". Mode is "google", "proxy" or "off"; Proxy is null unless Mode is "proxy".
// Password is true only while the app-store review account is on (TestAccountSettings) and proxy sign-in is off; the page
// then offers an email form.
public sealed record AuthOptionsView(
    bool Google,
    [param: PhoneValues("approval", "invite_only")] string SignupMode,
    IReadOnlyList<string> AllowedDomains,
    [param: PhoneValues("google", "proxy", "off")] string Mode,
    ProxyOptionsView? Proxy,
    bool Password);
