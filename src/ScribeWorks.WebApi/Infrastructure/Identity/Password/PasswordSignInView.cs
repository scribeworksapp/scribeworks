namespace ScribeWorks.WebApi.Infrastructure.Identity.Password;

// The answer to a password sign-in that worked: where the page goes next, the same local path Google sign-in would
// redirect to (ReturnTo.LocalOrHome), so the browser lands where it was going (such as the phone's /device-sign-in).
public sealed record PasswordSignInView(string ReturnTo);
