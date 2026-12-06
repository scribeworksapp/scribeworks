using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Tests.Support;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Tests;

[TestFixture]
public class DatabaseTests : ApiTestFixture
{
    [Test]
    public async Task Startup_WhenAppBoots_AppliesMigrationsToTheConfiguredSqliteFile()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        (await db.Database.GetAppliedMigrationsAsync()).ShouldNotBeEmpty();
        (await db.Database.GetPendingMigrationsAsync()).ShouldBeEmpty();
    }

    // Schema tests: the documented exception to API-only tests, because no route writes these tables yet.
    [Test]
    public async Task Migrate_WhenFreshDatabase_ShouldCreateCoreTables()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        foreach (var table in new[] { "Users", "DeviceSessions", "DeviceSignInCodes", "Recordings", "RecordingSegments" })
        {
            (await SchemaProbe.TableExistsAsync(db, table)).ShouldBeTrue(table);
        }

        if (!db.Database.IsNpgsql())
        {
            var tables = await db.Database
                .SqlQueryRaw<string>("SELECT name AS Value FROM sqlite_master WHERE type = 'table'")
                .ToListAsync();
            tables.ShouldNotContain("Notes");
            (await db.Database.GetAppliedMigrationsAsync()).ShouldContain(m => m.EndsWith("_V1"));
        }
    }

    [Test]
    public async Task Recording_WhenSameUserSourceAndExternalId_ShouldViolateUniqueIndex()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = new User { Id = Guid.NewGuid(), Email = "a@example.com", Name = "A" };
        db.Users.Add(user);
        db.Recordings.Add(NewRecording(user.Id));
        await db.SaveChangesAsync();

        db.Recordings.Add(NewRecording(user.Id));

        await Should.ThrowAsync<DbUpdateException>(() => db.SaveChangesAsync());
    }

    [Test]
    public async Task User_WhenEmailDiffersOnlyInCase_ShouldViolateUniqueIndex()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Users.Add(new User { Id = Guid.NewGuid(), Email = "Case@example.com", Name = "A" });
        await db.SaveChangesAsync();

        db.Users.Add(new User { Id = Guid.NewGuid(), Email = "case@EXAMPLE.com", Name = "B" });

        await Should.ThrowAsync<DbUpdateException>(() => db.SaveChangesAsync());
    }

    private static Recording NewRecording(Guid userId) => new()
    {
        Id = Guid.NewGuid(),
        UserId = userId,
        SourceKind = SourceKind.Plaud,
        SourceName = "Plaud",
        ExternalId = "device-file-1",
        Title = "Plaud · 5 Dec 07:15",
    };
}
