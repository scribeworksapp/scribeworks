using System.Security.Claims;
using ScribeWorks.WebApi.Features.Accounts;

namespace ScribeWorks.WebApi.Infrastructure.Identity;

// Builds the principal of a signed-in person from the stored user, so every way a person is signed in (the cookie's
// per-request refresh, a device bearer, the test scheme) carries the same claims. A rejected person still gets one: the
// Approved policy answers them 403 rejected.
public static class SessionPrincipal
{
    public const string IS_ADMIN_VALUE = "true";

    public static ClaimsPrincipal For(User user, string scheme)
    {
        var claims = new List<Claim>
        {
            new(ScribeWorksClaims.USER_ID, user.Id.ToString()),
            new(ScribeWorksClaims.EMAIL, user.Email),
            new(ScribeWorksClaims.NAME, user.Name),
            new(ScribeWorksClaims.STATE, user.State.ToString()),
        };
        if (user.IsAdmin)
        {
            claims.Add(new Claim(ScribeWorksClaims.IS_ADMIN, IS_ADMIN_VALUE));
        }
        return new ClaimsPrincipal(new ClaimsIdentity(claims, scheme, ScribeWorksClaims.NAME, roleType: null));
    }
}
