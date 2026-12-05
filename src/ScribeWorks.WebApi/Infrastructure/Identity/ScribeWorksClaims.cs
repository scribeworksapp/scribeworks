namespace ScribeWorks.WebApi.Infrastructure.Identity;

// The claim types of a signed-in person, the same whichever scheme signed them in.
public static class ScribeWorksClaims
{
    // The User id, as the standard "sub" claim.
    public const string USER_ID = "sub";

    public const string EMAIL = "email";

    public const string NAME = "name";

    // The UserState by name.
    public const string STATE = "state";

    // Present, as "true", only for an admin.
    public const string IS_ADMIN = "is_admin";
}
