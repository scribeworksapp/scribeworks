using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Accounts;

namespace ScribeWorks.WebApi.Infrastructure.Identity;

// 200 with body, after starting the person's session cookie (SessionCookie): how a sign-in route answers a sign-in that
// worked, so its controller stays a one-line delegation.
public sealed class SessionSignInResult(User user, object body) : IActionResult
{
    public async Task ExecuteResultAsync(ActionContext context)
    {
        await context.HttpContext.SignInAsync(SessionCookie.SCHEME, SessionCookie.PrincipalFor(user));
        await new OkObjectResult(body).ExecuteResultAsync(context);
    }
}
