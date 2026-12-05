namespace ScribeWorks.WebApi.Features.Accounts;

// What signing in with Google came to (C1, C2). User is set for SignedIn and Rejected only.
public enum SignInResult
{
    // A session may start: the person is Approved or Pending.
    SignedIn,

    // An admin turned this account off.
    Rejected,

    // The server is invite only and this email has no invite. Nothing was created.
    NotInvited,

    // The invite is for another email. Nothing was created or changed.
    WrongAccount,

    InviteUsed,

    InviteExpired,

    InviteNotFound,
}

public sealed record SignInOutcome(SignInResult Result, User? User = null)
{
    public static SignInOutcome Of(SignInResult result) => new(result);
}
