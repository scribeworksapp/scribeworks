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

    // The server is invite only and this email has no invite (/sign-in?error=not_invited&email=...).
    public const string NOT_INVITED = "not_invited";

    // The invite page's errors (/invite/{token}?error=): signed in with a different Google account than the invite's email,
    // or an invite that is used, expired, cancelled or unknown.
    public const string WRONG_ACCOUNT = "wrong_account";

    public const string INVITE_USED = "invite_used";

    public const string INVITE_EXPIRED = "invite_expired";

    public const string INVITE_NOT_FOUND = "invite_not_found";

    // /sign-in?error={error}&returnTo={returnTo}, so trying again still comes back to where the person was going.
    public static string SignInPath(string error, string returnTo)
        => $"/sign-in?error={Uri.EscapeDataString(error)}&returnTo={Uri.EscapeDataString(returnTo)}";
}
