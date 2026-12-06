namespace ScribeWorks.WebApi.Features.Accounts.SignIn;

// GET /api/admin/sign-in (C8, sign-in-settings.json). Mode is "google", "proxy_token", "proxy_header" or "off". Google is
// set in Google mode, Proxy in the two proxy modes. Every label is made on the server.
public sealed record SignInSettingsView(
    string Mode,
    IReadOnlyList<SignInModeView> Modes,
    SignInGoogleView? Google,
    SignInProxyView? Proxy,
    SignInFirstAdminView? FirstAdmin,
    IReadOnlyList<SignInPassThroughView> PassThrough);
