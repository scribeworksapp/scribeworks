using NUnit.Framework.Interfaces;
using NUnit.Framework.Internal;

namespace ScribeWorks.WebApi.Tests.Live.Scale;

// Skips a fixture, set-up included, unless SCRIBEWORKS_TEST_REDIS_URL names a Redis to run it against (CI's backend job runs
// one; locally, `docker run -d --rm -p 6379:6379 redis:7` and SCRIBEWORKS_TEST_REDIS_URL=localhost:6379).
[AttributeUsage(AttributeTargets.Class)]
public sealed class RequiresTestRedisAttribute : NUnitAttribute, IApplyToTest
{
    public const string SETTING = "SCRIBEWORKS_TEST_REDIS_URL";

    public static string? Url => Environment.GetEnvironmentVariable(SETTING) is { Length: > 0 } url ? url : null;

    public void ApplyToTest(Test test)
    {
        if (Url == null && test.RunState != RunState.NotRunnable)
        {
            test.RunState = RunState.Ignored;
            test.Properties.Set(PropertyNames.SkipReason, $"{SETTING} is not set, so there is no Redis to run against.");
        }
    }
}
