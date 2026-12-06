namespace ScribeWorks.WebApi.Features.Accounts.SignIn;

// GET /api/admin/sign-in/check (C8, sign-in-check.json): what this request carried and what ScribeWorks made of it. Problem is
// set for the first failed check. SignedInBy says whether this page loaded through the proxy or the existing cookie.
public sealed record SignInCheckView(
    string CameFrom,
    bool CameFromTrusted,
    IReadOnlyList<SignInCheckRowView> Checks,
    SignInProblemView? Problem,
    string SignedInBy);
