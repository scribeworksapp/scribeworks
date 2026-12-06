#pragma warning disable AG0003 // the contract takes the whole HttpContext: the request and its Items are both read

#pragma warning disable S1135 // a stub that says what replaces it
namespace ScribeWorks.WebApi.Infrastructure.Identity;

// TODO: passes every request on unchanged; the phone-path middleware replaces it with the rewrite from /api/app/ and the
// device key check.
public sealed class AppPathMiddleware(RequestDelegate next)
{
    public Task InvokeAsync(HttpContext context) => next(context);
}
