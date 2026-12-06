using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests;

[SetUpFixture]
public sealed class TestPostgresAssemblySetup
{
    [OneTimeTearDown]
    public void DropOwnedPostgresDatabases()
    {
        if (TestPostgresDatabases.IsEnabled)
        {
            TestPostgresDatabases.DropAllOwnedThisRun();
        }
    }
}