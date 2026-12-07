using NUnit.Framework.Interfaces;
using NUnit.Framework.Internal;

namespace ScribeWorks.WebApi.Tests.Support;

// Skips unless the suite runs against Postgres (SCRIBEWORKS_TEST_DB=postgres). The assertion needs the test app itself on Postgres.
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = false)]
public sealed class PostgresOnlyAttribute : NUnitAttribute, IApplyToTest
{
    public PostgresOnlyAttribute(string reason) => Reason = reason;

    public string Reason { get; }

    public void ApplyToTest(Test test)
    {
        if (!TestPostgresDatabases.IsEnabled && test.RunState != RunState.NotRunnable)
        {
            test.RunState = RunState.Skipped;
            test.Properties.Set(PropertyNames.SkipReason, Reason);
        }
    }
}
