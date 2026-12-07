namespace ScribeWorks.WebApi.Tests.Support;

internal sealed class TestPostgresModeScope : IDisposable
{
    private readonly string? _previousTestDb;

    public TestPostgresModeScope()
    {
        _previousTestDb = Environment.GetEnvironmentVariable(TestPostgresDatabases.TestDbSetting);
        Environment.SetEnvironmentVariable(TestPostgresDatabases.TestDbSetting, "postgres");
    }

    public void Dispose()
        => Environment.SetEnvironmentVariable(TestPostgresDatabases.TestDbSetting, _previousTestDb);
}