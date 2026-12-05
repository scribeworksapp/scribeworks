using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;

namespace ScribeWorks.WebApi.Tests.Summaries;

// Schema tests (Agent 0a's documented exception to API-only tests): the Summaries migration applies on a fresh database and
// on a V2 database that already holds people and recordings, and keeps what they hold.
[TestFixture]
public class SummariesSchemaTests
{
    private const string V2 = "20261205064936_V2";

    private static readonly string[] _tables =
        ["SummaryTemplates", "SummaryTemplateSections", "Summaries", "SummaryVersions", "SummaryParts", "LlmSettings"];

    [Test]
    public async Task Migrate_WhenDatabaseIsFresh_ShouldCreateEverySummaryTable()
    {
        await WithDatabaseAsync(async db =>
        {
            await db.Database.MigrateAsync();

            foreach (var table in _tables)
            {
                (await TableExistsAsync(db, table)).ShouldBeTrue(table);
            }
        });
    }

    [Test]
    public async Task Migrate_WhenV2DatabaseHasRecordings_ShouldKeepThemAndAddSummaryTables()
    {
        await WithDatabaseAsync(async db =>
        {
            await db.Database.GetService<IMigrator>().MigrateAsync(V2);
            var userId = Guid.NewGuid();
            var recordingId = Guid.NewGuid();
            await db.Database.ExecuteSqlAsync(
                $"""
                INSERT INTO "Users" ("Id","Email","Name","State","IsAdmin","CreatedAt") VALUES ({userId},'a@example.test','Ann','Approved',1,637000000000000000);
                INSERT INTO "Recordings" ("Id","UserId","SourceKind","SourceName","ExternalId","Title","RecordedAt","RecordedOffsetMinutes","DurationMs","Words","UploadedAt","DeletedAt")
                    VALUES ({recordingId},{userId},'Plaud','Pin','x','Weekly planning',637000000000000000,0,1800000,4402,637000000000000000,NULL);
                """);

            await db.Database.MigrateAsync();

            var user = await db.Users.AsNoTracking().SingleAsync();
            (user.Email, user.Name, user.IsAdmin).ShouldBe(("a@example.test", "Ann", true));
            user.SummaryMode.ShouldBeNull();
            user.SummaryTemplateId.ShouldBeNull();
            var recording = await db.Recordings.AsNoTracking().SingleAsync();
            (recording.Id, recording.Title, recording.Words).ShouldBe((recordingId, "Weekly planning", 4402));
            foreach (var table in _tables)
            {
                (await TableExistsAsync(db, table)).ShouldBeTrue(table);
            }
            db.Summaries.Add(new Summary { RecordingId = recordingId, State = SummaryState.Queued, QueuedAt = DateTimeOffset.UnixEpoch, UpdatedAt = DateTimeOffset.UnixEpoch });
            await db.SaveChangesAsync();
            (await db.Summaries.AsNoTracking().SingleAsync()).State.ShouldBe(SummaryState.Queued);
        });
    }

    [Test]
    public async Task Migrate_WhenSecondLlmSettingsRowIsWritten_ShouldRefuseIt()
    {
        await WithDatabaseAsync(async db =>
        {
            await db.Database.MigrateAsync();
            db.LlmSettings.Add(new LlmSettingsRow());
            await db.SaveChangesAsync();

            db.LlmSettings.Add(new LlmSettingsRow { Id = 2 });

            await Should.ThrowAsync<DbUpdateException>(() => db.SaveChangesAsync());
        });
    }

    private static async Task<bool> TableExistsAsync(AppDbContext db, string table)
        => await db.Database.SqlQuery<int>($"SELECT count(*) AS \"Value\" FROM sqlite_master WHERE type = 'table' AND name = {table}").SingleAsync() == 1;

    private static async Task WithDatabaseAsync(Func<AppDbContext, Task> test)
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite($"Data Source={dbPath}").Options;
            await using var db = new AppDbContext(options);
            await test(db);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }
}
