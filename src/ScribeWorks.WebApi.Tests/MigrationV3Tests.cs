using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Tests;

// Schema test (the documented exception to API-only tests): the webhooks migration turns SendToWebhooks on for every
// recording that was already there. It is the migration after SCR-363's CopiedAt/TranscribedAt one.
[TestFixture]
public class MigrationV3Tests
{
    private const string BEFORE = "20261205131108_V3";

    [Test]
    public async Task Migrate_WhenRecordingsExist_ShouldDefaultSendToWebhooksToTrue()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite($"Data Source={dbPath}").Options;
            await using var db = new AppDbContext(options);
            await db.Database.GetService<IMigrator>().MigrateAsync(BEFORE);
            var userId = Guid.NewGuid();
            await db.Database.ExecuteSqlAsync(
                $"""
                INSERT INTO "Users" ("Id","Email","Name","State","IsAdmin","CreatedAt") VALUES ({userId},'a@example.test','A','Approved',0,0);
                INSERT INTO "Recordings" ("Id","UserId","SourceKind","SourceName","ExternalId","Title","RecordedAt","RecordedOffsetMinutes","DurationMs","Words","UploadedAt","DeletedAt")
                    VALUES ({Guid.NewGuid()},{userId},'Plaud','Pin','x','T',0,0,1,0,0,NULL);
                """);

            await db.Database.MigrateAsync();

            (await db.Recordings.AsNoTracking().SingleAsync()).SendToWebhooks.ShouldBeTrue();
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }
}
