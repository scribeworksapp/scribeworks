using NUnit.Framework.Interfaces;
using NUnit.Framework.Internal;

namespace ScribeWorks.WebApi.Tests.Support;

[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
public sealed class RequiresTestS3Attribute : NUnitAttribute, IApplyToTest
{
    public const string SETTING = "SCRIBEWORKS_TEST_S3";

    public static string? ConnectionSettings => Environment.GetEnvironmentVariable(SETTING) is { Length: > 0 } value ? value : null;

    public void ApplyToTest(Test test)
    {
        if (ConnectionSettings == null && test.RunState != RunState.NotRunnable)
        {
            test.RunState = RunState.Ignored;
            test.Properties.Set(PropertyNames.SkipReason, $"{SETTING} is not set, so there is no S3-compatible store to run against.");
        }
    }
}