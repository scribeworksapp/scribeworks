using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Tests.Speakers;

// Schema test (the documented exception to API-only tests): V4 adds speakers over V3 data and keeps every row.
[TestFixture]
public class SpeakersSchemaTests
{
    private const string V3 = "20261205131108_V3";

    [Test]
    public async Task V4_WhenAppliedOverV3Data_ShouldKeepRecordingsAndSegments()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite($"Data Source={dbPath}").Options;
            await using var db = new AppDbContext(options);
            await db.Database.GetService<IMigrator>().MigrateAsync(V3);
            var userId = Guid.NewGuid();
            var recordingId = Guid.NewGuid();
            await db.Database.ExecuteSqlAsync(
                $"""
                INSERT INTO "Users" ("Id","Email","Name","State","IsAdmin","CreatedAt") VALUES ({userId},'a@example.test','A','Approved',0,637000000000000000);
                INSERT INTO "Recordings" ("Id","UserId","SourceKind","SourceName","ExternalId","Title","RecordedAt","RecordedOffsetMinutes","DurationMs","Words","UploadedAt")
                    VALUES ({recordingId},{userId},'Plaud','Pin','x','T',637000000000000000,420,9000,4,637000000000000000);
                INSERT INTO "RecordingSegments" ("RecordingId","Index","StartMs","EndMs","Text") VALUES ({recordingId},0,0,4000,'First line.');
                INSERT INTO "RecordingSegments" ("RecordingId","Index","StartMs","EndMs","Text") VALUES ({recordingId},1,4000,9000,'Second line.');
                """);

            await db.Database.MigrateAsync();

            var recording = await db.Recordings.AsNoTracking().SingleAsync();
            recording.Title.ShouldBe("T");
            recording.SpeakersState.ShouldBe(SpeakersState.None);
            recording.SpeakersProgress.ShouldBe(0);
            recording.SpeakersKeepFixes.ShouldBeFalse();
            recording.SpeakersFoundAt.ShouldBeNull();
            var segments = await db.RecordingSegments.AsNoTracking().OrderBy(s => s.Index).ToListAsync();
            segments.Select(s => s.Text).ShouldBe(["First line.", "Second line."]);
            segments.ShouldAllBe(s => s.MachineSpeakerId == null && s.HandSpeakerId == null);
            (await db.Speakers.CountAsync()).ShouldBe(0);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }
}
