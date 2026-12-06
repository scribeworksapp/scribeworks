using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Npgsql;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Data.Postgres;

[RequiresTestPostgres]
[TestFixture]
public sealed class AppSchemaPostgresTests
{
    private const string TenantSchema = "sw_tenant_probe";

    private const string Marker = "tenant-schema-plaintext-marker-636";

    private const string QuotedTableMarker = "quoted-table-plaintext-marker-636";

    private const string PublicMarker = "public-only-should-not-be-required";

    private const string QuotedTable = "tenant-secret\"probe";

    [Test]
    public async Task SchemaProbeAndSecretsScan_WhenSearchPathIsNotPublic_ShouldUseCurrentSchema()
    {
        var baseConnection = TestPostgresDatabases.CreateEmpty();
        await using (var setup = new NpgsqlConnection(baseConnection))
        {
            await setup.OpenAsync();
            await using var create = new NpgsqlCommand($"CREATE SCHEMA \"{TenantSchema}\"", setup);
            await create.ExecuteNonQueryAsync();
            await using var publicTrap = new NpgsqlCommand(
                """
                CREATE TABLE IF NOT EXISTS public.sw_public_trap (payload text NOT NULL);
                DELETE FROM public.sw_public_trap;
                INSERT INTO public.sw_public_trap (payload) VALUES (@marker);
                """, setup);
            publicTrap.Parameters.AddWithValue("marker", PublicMarker);
            await publicTrap.ExecuteNonQueryAsync();
        }

        var builder = new NpgsqlConnectionStringBuilder(baseConnection) { SearchPath = $"{TenantSchema},public" };
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 7, 8, 0, 0, TimeSpan.Zero));
        await using var factory = TestAppFactory.Create(
            TestAppFactory.NewDatabasePath(),
            "admin@example.test",
            clock,
            extraConfig: new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = builder.ConnectionString });

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        (await SchemaProbe.TableExistsAsync(db, "Users")).ShouldBeTrue();
        (await SchemaProbe.IndexExistsAsync(db, "IX_Recordings_UserId_SourceKind_ExternalId")).ShouldBeTrue();

        await db.Database.ExecuteSqlRawAsync(
            """
            CREATE TABLE IF NOT EXISTS tenant_secret_probe (payload text NOT NULL);
            DELETE FROM tenant_secret_probe;
            INSERT INTO tenant_secret_probe (payload) VALUES ({0});
            """, Marker);

        var quotedTableSql = "\"" + QuotedTable.Replace("\"", "\"\"", StringComparison.Ordinal) + "\"";
        await db.Database.OpenConnectionAsync();
        await using (var command = db.Database.GetDbConnection().CreateCommand())
        {
            command.CommandText = "CREATE TABLE IF NOT EXISTS " + quotedTableSql + " (payload text NOT NULL)";
            await command.ExecuteNonQueryAsync();
            command.CommandText = "DELETE FROM " + quotedTableSql;
            await command.ExecuteNonQueryAsync();
            command.CommandText = "INSERT INTO " + quotedTableSql + " (payload) VALUES (@marker)";
            var parameter = command.CreateParameter();
            parameter.ParameterName = "marker";
            parameter.Value = QuotedTableMarker;
            command.Parameters.Add(parameter);
            await command.ExecuteNonQueryAsync();
        }

        var bytes = await PostgresAppSchemaText.AllBaseTableRowsAsync(db);
        bytes.ShouldContain(Marker);
        bytes.ShouldContain(QuotedTableMarker);
        bytes.ShouldNotContain(PublicMarker);

        (await db.Database.SqlQueryRaw<int>("SELECT COUNT(*)::int AS \"Value\" FROM public.sw_public_trap").SingleAsync())
            .ShouldBeGreaterThan(0);
    }
}