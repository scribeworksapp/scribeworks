namespace ScribeWorks.WebApi.Infrastructure.Identity.Google;

// The error codes sign-in puts on /sign-in?error=. The sign-in page turns each into a message.
public static class SignInErrors
{
    // The person cancelled on Google's consent screen.
    public const string CANCELLED = "cancelled";

    // A stale or forged state, a failed code exchange, Google unreachable, or an ID token without a subject or email.
    public const string FAILED = "failed";

    // Google didn't say the email is verified.
    public const string UNVERIFIED = "unverified";

    // An admin rejected (or revoked) this account.
    public const string REJECTED = "rejected";

    // /sign-in?error={error}&returnTo={returnTo}, so trying again still comes back to where the person was going.
    public static string SignInPath(string error, string returnTo)
        => $"/sign-in?error={Uri.EscapeDataString(error)}&returnTo={Uri.EscapeDataString(returnTo)}";
}
