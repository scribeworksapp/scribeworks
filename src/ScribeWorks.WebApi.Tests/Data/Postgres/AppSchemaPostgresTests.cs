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
            publicTrap.Parameters.AddWithValue("marker", "public-only-should-not-be-required");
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

        var bytes = await PostgresAppSchemaText.AllBaseTableRowsAsync(db);
        bytes.ShouldContain(Marker);

        (await db.Database.SqlQueryRaw<int>("SELECT COUNT(*)::int AS \"Value\" FROM public.sw_public_trap").SingleAsync())
            .ShouldBeGreaterThan(0);
    }
}