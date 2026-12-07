using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Tests.Speakers.Phone;

// Schema test (the documented exception to API-only tests): the phone speakers migration keeps existing rows.
[TestFixture]
public class PhoneSpeakersDataTests
{
    private const string BEFORE = "20261206145028_LockScreenStart";

    [Test]
    public async Task Migration_WhenAppliedOverExistingData_ShouldKeepRowsAndDefaultTheNewFields()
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
                INSERT INTO "Users" ("Id","Email","Name","State","IsAdmin","CreatedAt") VALUES ({userId},'a@example.test','A','Approved',0,637000000000000000);
                INSERT INTO "Recordings" ("Id","UserId","SourceKind","SourceName","ExternalId","Title","RecordedAt","RecordedOffsetMinutes","DurationMs","Words","UploadedAt")
                    VALUES ({recordingId},{userId},'Plaud','Pin','x','T',637000000000000000,420,9000,4,637000000000000000);
                """);

            await db.Database.MigrateAsync();

            var recording = await db.Recordings.AsNoTracking().SingleAsync();
            recording.Title.ShouldBe("T");
            recording.SpeakersSource.ShouldBe(SpeakersSource.None);
            recording.SpeakersPhoneName.ShouldBeNull();
            (await db.RecordingSpeakerTurns.CountAsync()).ShouldBe(0);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    public async Task Turns_WhenSaved_ShouldRoundTripInOrderWithTheirSpeakerNumbers()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite($"Data Source={dbPath}").Options;
            await using var db = new AppDbContext(options);
            await db.Database.MigrateAsync();
            var userId = Guid.NewGuid();
            var recordingId = Guid.NewGuid();
            await db.Database.ExecuteSqlAsync(
                $"""
                INSERT INTO "Users" ("Id","Email","Name","State","IsAdmin","CreatedAt") VALUES ({userId},'a@example.test','A','Approved',0,637000000000000000);
                INSERT INTO "Recordings" ("Id","UserId","SourceKind","SourceName","ExternalId","Title","RecordedAt","RecordedOffsetMinutes","DurationMs","Words","UploadedAt","SpeakersSource","SpeakersPhoneName")
                    VALUES ({recordingId},{userId},'Plaud','Pin','x','T',637000000000000000,420,9000,4,637000000000000000,'Phone','Pixel 8');
                """);
            db.RecordingSpeakerTurns.AddRange(
                new RecordingSpeakerTurn { RecordingId = recordingId, Index = 1, StartMs = 4000, EndMs = 9000, Number = 2 },
                new RecordingSpeakerTurn { RecordingId = recordingId, Index = 0, StartMs = 0, EndMs = 4000, Number = 1 });
            await db.SaveChangesAsync();

            var recording = await db.Recordings.AsNoTracking().SingleAsync();
            recording.SpeakersSource.ShouldBe(SpeakersSource.Phone);
            recording.SpeakersPhoneName.ShouldBe("Pixel 8");
            var turns = await db.RecordingSpeakerTurns.AsNoTracking().OrderBy(t => t.Index).ToListAsync();
            turns.Select(t => (t.StartMs, t.EndMs, t.Number)).ShouldBe([(0L, 4000L, 1), (4000L, 9000L, 2)]);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }
}
