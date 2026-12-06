using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Tests.Support;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Cleanup.Data;

namespace ScribeWorks.WebApi.Tests.Cleanup;

// Schema test (the documented exception to API-only tests): the clean-up migration gives every person who was already there
// auto clean-up on, Light mode and "open in Clean".
[TestFixture]
[SqliteOnly("Steps named SQLite migrations on a temporary SQLite file.")]
public class CleanupMigrationTests
{
    private const string BEFORE = "20261206041112_V5";

    [Test]
    public async Task Migration_WhenApplied_ShouldDefaultExistingUsersToLightAutoClean()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite($"Data Source={dbPath}").Options;
            await using var db = new AppDbContext(options);
            await db.Database.GetService<IMigrator>().MigrateAsync(BEFORE);
            await db.Database.ExecuteSqlAsync(
                $"""INSERT INTO "Users" ("Id","Email","Name","State","IsAdmin","CreatedAt") VALUES ({Guid.NewGuid()},'a@example.test','A','Approved',0,0);""");

            await db.Database.MigrateAsync();

            var user = await db.Users.AsNoTracking().SingleAsync();
            user.CleanupAuto.ShouldBeTrue();
            user.CleanupDefaultMode.ShouldBe(CleanupMode.Light);
            user.CleanupOpenIn.ShouldBe(CleanupOpenIn.Clean);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }
}
