using NUnit.Framework.Interfaces;
using NUnit.Framework.Internal;

namespace ScribeWorks.WebApi.Tests.Support;

[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
public sealed class RequiresTestPostgresAttribute : NUnitAttribute, IApplyToTest
{
    public const string SETTING = "SCRIBEWORKS_TEST_POSTGRES";

    public static string? ConnectionString => Environment.GetEnvironmentVariable(SETTING) is { Length: > 0 } value ? value : null;

    public void ApplyToTest(Test test)
    {
        if (ConnectionString == null && test.RunState != RunState.NotRunnable)
        {
            test.RunState = RunState.Ignored;
            test.Properties.Set(PropertyNames.SkipReason, $"{SETTING} is not set, so there is no Postgres to run against.");
        }
    }
}