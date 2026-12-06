using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Tests.Support;
using ScribeWorks.WebApi.Features.Agents.Settings;

namespace ScribeWorks.WebApi.Tests.Agents.Data;

// Schema tests (the documented exception to API-only tests): the Agents migration and its Down.
[TestFixture]
public class MigrationTests : AgentsDataFixture
{
    private const string BEFORE = "20261206041112_V5";

    private static readonly string[] Tables =
        ["OAuthClients", "OAuthRequests", "OAuthCodes", "AgentConnections", "AgentTokens", "AgentActivity", "ServerSettings", "RecordingSegmentsFts"];

    [Test]
    [SqliteOnly("Reads sqlite_master for agent and FTS table names.")]
    public async Task Migration_WhenApplied_ShouldCreateAgentTablesAndSeedSwitchOn()
    {
        var found = await UseAsync<AppDbContext, List<string>>(async db => await db.Database
            .SqlQuery<string>($"SELECT name AS Value FROM sqlite_master WHERE type = 'table'").ToListAsync());

        Tables.Except(found).ShouldBeEmpty();
        (await UseAsync<IAgentAccessSwitch, bool>(s => s.IsOnAsync())).ShouldBeTrue();
        await UseAsync<IAgentAccessSwitch>(s => s.SetAsync(false));
        (await UseAsync<IAgentAccessSwitch, bool>(s => s.IsOnAsync())).ShouldBeFalse();
        await UseAsync<IAgentAccessSwitch>(s => s.SetAsync(true));
    }

    [Test]
    [SqliteOnly("Rolls back SQLite migrations and reads sqlite_master.")]
    public async Task Migration_WhenRolledBack_ShouldDropTablesTriggersAndFts()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite($"Data Source={dbPath}").Options;
            await using var db = new AppDbContext(options);
            await db.Database.MigrateAsync();

            await db.Database.GetService<IMigrator>().MigrateAsync(BEFORE);

            var left = await db.Database.SqlQuery<string>($"SELECT name AS Value FROM sqlite_master WHERE name LIKE 'RecordingSegments%Fts%' OR name IN ('OAuthClients','AgentTokens','ServerSettings')").ToListAsync();
            left.ShouldBeEmpty();
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    [SqliteOnly("Queries SQLite fts5 RecordingSegmentsFts with MATCH.")]
    public async Task Migration_WhenSegmentsAlreadyExist_ShouldBackfillTheFts()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite($"Data Source={dbPath}").Options;
            await using var db = new AppDbContext(options);
            await db.Database.GetService<IMigrator>().MigrateAsync(BEFORE);
            var userId = Guid.NewGuid();
            var recordingId = Guid.NewGuid();
            await db.Database.ExecuteSqlAsync(
                $"""
                INSERT INTO "Users" ("Id","Email","Name","State","IsAdmin","CreatedAt") VALUES ({userId},'a@example.test','A','Approved',0,0);
                INSERT INTO "Recordings" ("Id","UserId","SourceKind","SourceName","ExternalId","Title","RecordedAt","RecordedOffsetMinutes","DurationMs","Words","UploadedAt","DeletedAt")
                    VALUES ({recordingId},{userId},'Plaud','Pin','x','T',0,0,1,0,0,NULL);
                INSERT INTO "RecordingSegments" ("RecordingId","Index","StartMs","EndMs","Text") VALUES ({recordingId},0,0,10,'Quarterly roadmap review');
                """);

            await db.Database.MigrateAsync();

            var hits = await db.Database.SqlQuery<string>($"SELECT \"Text\" AS Value FROM \"RecordingSegmentsFts\" WHERE \"RecordingSegmentsFts\" MATCH 'roadmap'").ToListAsync();
            hits.ShouldBe(["Quarterly roadmap review"]);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }
}
