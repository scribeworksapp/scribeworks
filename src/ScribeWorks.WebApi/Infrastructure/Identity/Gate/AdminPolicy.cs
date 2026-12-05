namespace ScribeWorks.WebApi.Infrastructure.Identity.Gate;

// An approved admin. A non-admin gets 403 admins_only, and a pending person pending_approval. AuthSetup registers it.
public static class AdminPolicy
{
    public const string NAME = "Admin";
}
