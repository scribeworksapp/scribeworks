using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Tests;

// Schema test (the documented exception to API-only tests): V2 turns the text instants V1 stored into UTC ticks without
// moving any of them, and keeps each recording's offset.
[TestFixture]
public class MigrationV2Tests
{
    private const string V1 = "20261205053058_V1";

    [Test]
    public async Task Migrate_WhenV1RowsHoldTextInstants_ShouldKeepEveryInstantAndOffset()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite($"Data Source={dbPath}").Options;
            await using var db = new AppDbContext(options);
            await db.Database.GetService<IMigrator>().MigrateAsync(V1);
            var userId = Guid.NewGuid();
            var recordingId = Guid.NewGuid();
            await db.Database.ExecuteSqlAsync(
                $"""
                INSERT INTO "Users" ("Id","Email","Name","State","IsAdmin","CreatedAt") VALUES ({userId},'a@example.test','A','Approved',0,'2026-12-05 00:00:00+00:00');
                INSERT INTO "Recordings" ("Id","UserId","SourceKind","SourceName","ExternalId","Title","RecordedAt","DurationMs","Words","UploadedAt","DeletedAt")
                    VALUES ({recordingId},{userId},'Plaud','Pin','x','T','2026-12-05 07:15:00.5+07:00',1,0,'2026-12-05 00:15:30.1234567+00:00',NULL);
                INSERT INTO "Recordings" ("Id","UserId","SourceKind","SourceName","ExternalId","Title","RecordedAt","DurationMs","Words","UploadedAt","DeletedAt")
                    VALUES ({Guid.NewGuid()},{userId},'Plaud','Pin','y','U','2026-12-05 01:00:00-05:30',1,0,'2026-12-05 00:15:30+00:00','2026-12-06 00:00:00+00:00');
                INSERT INTO "DeviceSignInCodes" ("CodeHash","UserId","DeviceName","Challenge","CreatedAt","UsedAt")
                    VALUES ('h1',{userId},'Pixel','c','2026-12-05 00:01:00.25+00:00','2026-12-05 00:02:00+00:00'),
                           ('h2',{userId},'Pixel','c','2026-12-05 00:03:00+00:00',NULL);
                INSERT INTO "DeviceSessions" ("Id","UserId","DeviceName","SecretHash","CreatedAt","LastUsedAt","ExpiresAt","EndedAt","EndReason")
                    VALUES ({Guid.NewGuid()},{userId},'Pixel','s','2026-12-05 00:05:00+00:00','2026-12-05 00:06:00.5+00:00','2027-01-04 00:05:00+00:00','2026-12-05 00:07:00+00:00','AppSignOut'),
                           ({Guid.NewGuid()},{userId},'Pixel','t','2026-12-05 00:05:00+00:00','2026-12-05 00:06:00+00:00','2027-01-04 00:05:00+00:00',NULL,NULL);
                """);

            await db.Database.MigrateAsync();

            var rows = await db.Recordings.AsNoTracking().OrderBy(r => r.ExternalId).ToListAsync();
            rows[0].RecordedAt.UtcDateTime.ShouldBe(new DateTime(2026, 12, 5, 0, 15, 0, 500, DateTimeKind.Utc));
            rows[0].RecordedOffset.ShouldBe(TimeSpan.FromHours(7));
            rows[0].UploadedAt.UtcTicks.ShouldBe(new DateTimeOffset(2026, 12, 5, 0, 15, 30, TimeSpan.Zero).UtcTicks + 1234567);
            rows[0].DeletedAt.ShouldBeNull();
            rows[1].RecordedAt.UtcDateTime.ShouldBe(new DateTime(2026, 12, 5, 6, 30, 0, DateTimeKind.Utc));
            rows[1].RecordedOffset.ShouldBe(TimeSpan.FromMinutes(-330));
            rows[1].DeletedAt.ShouldBe(new DateTimeOffset(2026, 12, 6, 0, 0, 0, TimeSpan.Zero));
            var codes = await db.DeviceSignInCodes.AsNoTracking().OrderBy(c => c.CodeHash).ToListAsync();
            codes[0].CreatedAt.UtcTicks.ShouldBe(new DateTimeOffset(2026, 12, 5, 0, 1, 0, TimeSpan.Zero).UtcTicks + 2500000);
            codes[0].UsedAt.ShouldBe(new DateTimeOffset(2026, 12, 5, 0, 2, 0, TimeSpan.Zero));
            codes[1].UsedAt.ShouldBeNull();
            var sessions = await db.DeviceSessions.AsNoTracking().OrderBy(x => x.SecretHash).ToListAsync();
            sessions[0].CreatedAt.ShouldBe(new DateTimeOffset(2026, 12, 5, 0, 5, 0, TimeSpan.Zero));
            sessions[0].LastUsedAt.UtcTicks.ShouldBe(new DateTimeOffset(2026, 12, 5, 0, 6, 0, TimeSpan.Zero).UtcTicks + 5000000);
            sessions[0].ExpiresAt.ShouldBe(new DateTimeOffset(2027, 1, 4, 0, 5, 0, TimeSpan.Zero));
            sessions[0].EndedAt.ShouldBe(new DateTimeOffset(2026, 12, 5, 0, 7, 0, TimeSpan.Zero));
            sessions[1].EndedAt.ShouldBeNull();
            (await db.Users.SingleAsync()).CreatedAt.ShouldBe(new DateTimeOffset(2026, 12, 5, 0, 0, 0, TimeSpan.Zero));
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }
}
