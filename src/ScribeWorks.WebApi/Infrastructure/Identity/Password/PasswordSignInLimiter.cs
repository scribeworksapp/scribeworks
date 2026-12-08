using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Agents.OAuth.RateLimits;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Password;

// POST /api/auth/password is anonymous and answers whether a password is right, so each caller gets PER_MINUTE attempts a
// minute, right or wrong; over it the answer is 429 too_many_attempts.
[RegisterSingleton(Concrete = true)]
public class PasswordSignInLimiter(TimeProvider clock) : FixedWindowLimiter(clock, PER_MINUTE)
{
    public const int PER_MINUTE = 10;
}
