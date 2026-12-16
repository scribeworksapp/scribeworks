using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Accounts;

// GET /api/me: who is signed in. A signed-out caller gets SignedOut, never a 401, so the SPA can decide what to show.
public record MeView(bool SignedIn, string? Name, string? Email, string? PhotoUrl, [param: PhoneValues("pending", "approved", "rejected")] string? State, bool IsAdmin)
{
    public static MeView From(User? user) => user == null
        ? new MeView(false, null, null, null, null, false)
        : new MeView(true, user.Name, user.Email, user.PhotoUrl, user.State.ToString().ToLowerInvariant(), user.IsAdmin);
}
