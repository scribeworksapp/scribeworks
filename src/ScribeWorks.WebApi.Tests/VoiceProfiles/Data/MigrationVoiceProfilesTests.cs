using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Data;

// Schema test (the documented exception to API-only tests): the VoiceProfiles migration over a database that already holds
// people, recordings and speakers. The Postgres twin is built by CI's Postgres migration run.
[TestFixture]
[SqliteOnly("Steps named SQLite migrations on a temporary SQLite file.")]
public class MigrationVoiceProfilesTests
{
    private const string BEFORE = "20261207155033_LlmProviders";

    private const string BEFORE_SHARED = "20261219020715_RecordingTags";

    [Test]
    public async Task VoiceProfiles_WhenAppliedOverExistingData_ShouldKeepRecordingsAndSpeakersAndSetSwitchOff()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite($"Data Source={dbPath}").Options;
            await using var db = new AppDbContext(options);
            await db.Database.GetService<IMigrator>().MigrateAsync(BEFORE);
            // SQLite compares text exactly and EF writes a Guid in upper case, so the rows are written that way.
            var userId = Guid.NewGuid().ToString().ToUpperInvariant();
            var recordingId = Guid.NewGuid();
            var speakerId = Guid.NewGuid();
            var insertUser = $"""
                INSERT INTO "Users" ("Id","Email","Name","State","IsAdmin","CreatedAt","CleanupAuto","CleanupDefaultMode","CleanupOpenIn") VALUES ('{userId}','ana@example.test','Ana','Approved',0,0,1,'Light','Clean');
                """;
            await db.Database.ExecuteSqlRawAsync(insertUser);
            await InsertRecordingAsync(db, recordingId, userId);
            var insertSpeaker = $"""
                INSERT INTO "Speakers" ("Id","RecordingId","Number","Name","CreatedAt") VALUES ('{speakerId.ToString().ToUpperInvariant()}','{recordingId.ToString().ToUpperInvariant()}',1,'Ana',0);
                """;
            await db.Database.ExecuteSqlRawAsync(insertSpeaker);

            await db.Database.MigrateAsync();

            (await db.Recordings.AsNoTracking().CountAsync(r => r.Id == recordingId)).ShouldBe(1);
            var speaker = await db.Speakers.AsNoTracking().SingleAsync(s => s.Id == speakerId);
            (speaker.Name, speaker.VoiceMatch, speaker.VoiceScore, speaker.VoiceModelSha).ShouldBe(("Ana", VoiceMatch.None, null, null));
            var settings = await db.ServerSettings.AsNoTracking().SingleAsync();
            (settings.VoiceProfilesEnabled, settings.VoiceUnusedMonths, settings.VoicePolicyUrl).ShouldBe((false, 12, null));
            (await db.Users.AsNoTracking().SingleAsync()).LastSeenAt.ShouldBeNull();
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    public async Task SharedVoiceMatching_WhenAppliedOverOldData_ShouldSwitchOffWithNoPlacesAndKeepOwnMatches()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite($"Data Source={dbPath}").Options;
            await using var db = new AppDbContext(options);
            await db.Database.GetService<IMigrator>().MigrateAsync(BEFORE_SHARED);
            var userId = Guid.NewGuid().ToString().ToUpperInvariant();
            var recordingId = Guid.NewGuid();
            var speakerId = Guid.NewGuid();
            var insertUser = $"""
                INSERT INTO "Users" ("Id","Email","Name","State","IsAdmin","CreatedAt","CleanupAuto","CleanupDefaultMode","CleanupOpenIn") VALUES ('{userId}','ana@example.test','Ana','Approved',0,0,1,'Light','Clean');
                """;
            await db.Database.ExecuteSqlRawAsync(insertUser);
            await InsertRecordingAsync(db, recordingId, userId);
            var insertSpeaker = $"""
                INSERT INTO "Speakers" ("Id","RecordingId","Number","Name","CreatedAt","VoiceMatch","VoiceScore") VALUES ('{speakerId.ToString().ToUpperInvariant()}','{recordingId.ToString().ToUpperInvariant()}',1,'Ana',0,'Matched',0.8);
                """;
            await db.Database.ExecuteSqlRawAsync(insertSpeaker);

            await db.Database.MigrateAsync();

            var settings = await db.ServerSettings.AsNoTracking().SingleAsync();
            (settings.SharedMatchingEnabled, settings.SharedMatchingPlaces).ShouldBe((false, null));
            var speaker = await db.Speakers.AsNoTracking().SingleAsync(s => s.Id == speakerId);
            (speaker.Name, speaker.VoiceMatch, speaker.VoiceScore, speaker.VoiceUserId).ShouldBe(("Ana", VoiceMatch.Matched, 0.8, null));
            (await db.VoiceDeclines.AsNoTracking().CountAsync()).ShouldBe(0);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    // Names every column of the Recordings table that has no default, so the insert doesn't depend on the schema's later columns.
    private static async Task InsertRecordingAsync(AppDbContext db, Guid recordingId, string userId)
    {
        var columns = new List<(string Name, string Value)>();
        await using var command = db.Database.GetDbConnection().CreateCommand();
        await db.Database.OpenConnectionAsync();
        command.CommandText = "SELECT name, type, \"notnull\", dflt_value FROM pragma_table_info('Recordings')";
        await using (var reader = await command.ExecuteReaderAsync())
        {
            while (await reader.ReadAsync())
            {
                if (reader.GetInt32(2) == 0 || !reader.IsDBNull(3))
                {
                    continue;
                }

                var name = reader.GetString(0);
                var value = name switch
                {
                    "Id" => $"'{recordingId.ToString().ToUpperInvariant()}'",
                    "UserId" => $"'{userId}'",
                    _ => reader.GetString(1).ToUpperInvariant() == "TEXT" ? "'x'" : "0",
                };
                columns.Add((name, value));
            }
        }

        var sql = $"INSERT INTO \"Recordings\" ({string.Join(",", columns.Select(c => $"\"{c.Name}\""))}) VALUES ({string.Join(",", columns.Select(c => c.Value))});";
        await db.Database.ExecuteSqlRawAsync(sql);
    }
}
