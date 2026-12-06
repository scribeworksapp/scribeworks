namespace ScribeWorks.WebApi.Data;

public static class DatabaseProviders
{
    public const string ConnectionSetting = "SCRIBEWORKS_DB_CONNECTION";

    public const string ProviderAnnotation = "ScribeWorks:DatabaseProvider";

    public const string Sqlite = "sqlite";

    public const string Postgres = "postgres";

    public static bool UsesPostgres(IConfiguration configuration) =>
        !string.IsNullOrWhiteSpace(configuration[ConnectionSetting]);
}