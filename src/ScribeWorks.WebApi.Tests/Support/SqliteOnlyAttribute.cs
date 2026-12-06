using NUnit.Framework.Interfaces;
using NUnit.Framework.Internal;

namespace ScribeWorks.WebApi.Tests.Support;

// Skips when the suite runs against Postgres (SCRIBEWORKS_TEST_DB=postgres). The assertion inspects SQLite itself.
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = false)]
public sealed class SqliteOnlyAttribute : NUnitAttribute, IApplyToTest
{
    public SqliteOnlyAttribute(string reason) => Reason = reason;

    public string Reason { get; }

    public void ApplyToTest(Test test)
    {
        if (TestPostgresDatabases.IsEnabled && test.RunState != RunState.NotRunnable)
        {
            test.RunState = RunState.Skipped;
            test.Properties.Set(PropertyNames.SkipReason, Reason);
        }
    }
}