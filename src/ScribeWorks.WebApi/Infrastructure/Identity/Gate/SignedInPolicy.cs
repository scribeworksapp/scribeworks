namespace ScribeWorks.WebApi.Infrastructure.Identity.Gate;

// Any signed-in person, whatever their state: GET /api/me and sign-out, so a pending person can see who they are and
// sign out. AuthSetup registers it.
public static class SignedInPolicy
{
    public const string NAME = "SignedIn";
}
