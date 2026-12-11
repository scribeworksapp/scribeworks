using System.Net;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Infrastructure.Identity.Google;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Password;

// Password sign-in, which only the review account has (TestAccountSettings). Every refusal is the same 401 with the same
// code, whatever the reason: password sign-in off (or proxy sign-in on), another email, a wrong password, or the account
// missing, rejected or made an admin. A password never opens an admin session. Logs name the kind of refusal, never an
// email or a password.
[RegisterPerRequest]
public sealed class PasswordSignIn(
    TestAccountSettings settings,
    ProxySignInSettings proxy,
    IUserAccounts accounts,
    ILastSeen lastSeen,
    PasswordSignInLimiter limiter,
    ILogger<PasswordSignIn> logger)
{
    public const string REFUSED = "sign_in_refused";

    public const string TOO_MANY_ATTEMPTS = "too_many_attempts";

    public async Task<SessionSignInResult> SignInAsync(PasswordSignInRequest request, IPAddress? remoteAddress)
    {
        if (!limiter.TryAcquire(remoteAddress, out _))
        {
            throw new TooManyRequestsException(TOO_MANY_ATTEMPTS);
        }
        if (proxy.IsConfigured || !settings.Matches(request.Email, request.Password))
        {
            logger.LogInformation("Password sign-in refused: password sign-in is off or the email and password don't match");
            throw new UnauthorizedException(REFUSED);
        }
        var user = await accounts.FindByEmailAsync(settings.Email!);
        if (user == null || user.State != UserState.Approved || user.IsAdmin)
        {
            logger.LogWarning("Password sign-in refused: the review account is missing, not approved or an admin");
            throw new UnauthorizedException(REFUSED);
        }
        await lastSeen.TouchAsync(user.Id);
        return new SessionSignInResult(user, new PasswordSignInView(ReturnTo.LocalOrHome(request.ReturnTo)));
    }
}
