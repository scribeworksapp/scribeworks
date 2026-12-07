using Npgsql;

namespace ScribeWorks.WebApi.Tests.Support;

public static class TestPostgresServer
{
    public static string AdminConnectionString
    {
        get
        {
            var configured = RequiresTestPostgresAttribute.ConnectionString
                ?? throw new InvalidOperationException($"{RequiresTestPostgresAttribute.SETTING} is not set.");
            return new NpgsqlConnectionStringBuilder(configured)
            {
                Database = "postgres",
                Pooling = false,
                Timezone = "UTC",
            }.ConnectionString;
        }
    }
}