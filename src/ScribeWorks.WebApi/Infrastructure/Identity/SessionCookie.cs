using System.Security.Claims;
using Microsoft.AspNetCore.Authentication.Cookies;
using ScribeWorks.WebApi.Features.Accounts;

namespace ScribeWorks.WebApi.Infrastructure.Identity;

// What every sign-in (Google, the review account's password) hands HttpContext.SignInAsync to start a person's cookie
// session, so each carries the same scheme and claims (SessionPrincipal):
// http.SignInAsync(SessionCookie.SCHEME, SessionCookie.PrincipalFor(user)). Callers check State first: a rejected person
// gets no session.
public static class SessionCookie
{
    public const string SCHEME = CookieAuthenticationDefaults.AuthenticationScheme;

    public static ClaimsPrincipal PrincipalFor(User user) => SessionPrincipal.For(user, SCHEME);
}
