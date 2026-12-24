using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Pipeline;
using ScribeWorks.WebApi.Features.Corrections;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Summaries.Pipeline;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Cleanup;
using ScribeWorks.WebApi.Tests.Recordings;
using ScribeWorks.WebApi.Tests.Speakers;
using ScribeWorks.WebApi.Tests.Summaries;
using ScribeWorks.WebApi.Tests.Summaries.Pipeline;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Corrections;

// The migration test (the documented exception to API-only tests): every recording that was there before runs were kept gets one
// backfill run from its engine, phone name and transcribed-at.
[TestFixture]
public class TranscriptCorrectionsMigrationTests
{
    private const string BEFORE_SQLITE = "20261212074807_RecordingLanguages";
    private const string BEFORE_POSTGRES = "20261212074826_RecordingLanguages";

    [Test]
    public async Task Migration_ShouldBackfillOneRunPerExistingRecording()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite($"Data Source={dbPath}").Options;
            await using var db = new AppDbContext(options);
            await db.Database.GetService<IMigrator>().MigrateAsync(BEFORE_SQLITE);
            var userId = Guid.NewGuid();
            var transcribed = Guid.NewGuid();
            var untranscribed = Guid.NewGuid();
            var transcribedTicks = new DateTimeOffset(2026, 12, 5, 8, 29, 0, TimeSpan.Zero).UtcTicks;
            await db.Database.ExecuteSqlAsync(
                $"""
                INSERT INTO "Users" ("Id","Email","Name","State","IsAdmin","CreatedAt") VALUES ({userId},'a@example.test','A','Approved',0,0);
                INSERT INTO "Recordings" ("Id","UserId","SourceKind","SourceName","ExternalId","Title","RecordedAt","RecordedOffsetMinutes","DurationMs","Words","UploadedAt","Engine","PhoneName","TranscribedAt")
                    VALUES ({transcribed},{userId},'Plaud','Pin','x','T',0,0,1,0,5,'whisper-small','Pixel 9',{transcribedTicks});
                INSERT INTO "Recordings" ("Id","UserId","SourceKind","SourceName","ExternalId","Title","RecordedAt","RecordedOffsetMinutes","DurationMs","Words","UploadedAt","Engine","PhoneName","TranscribedAt")
                    VALUES ({untranscribed},{userId},'Plaud','Pin','y','T',0,0,1,0,7,NULL,NULL,NULL);
                """);

            await db.Database.MigrateAsync();

            var runs = await db.TranscriptionRuns.AsNoTracking().OrderBy(r => r.RecordingId).ToListAsync();
            runs.Count.ShouldBe(2);
            runs.ShouldAllBe(r => r.Source == TranscriptionRunSource.Backfill);
            var first = runs.Single(r => r.RecordingId == transcribed);
            first.Engine.ShouldBe("whisper-small");
            first.PhoneName.ShouldBe("Pixel 9");
            first.CreatedAt.UtcTicks.ShouldBe(transcribedTicks);
            var second = runs.Single(r => r.RecordingId == untranscribed);
            second.Engine.ShouldBeNull();
            second.CreatedAt.UtcTicks.ShouldBe(7);
            (await db.ServerSettings.AsNoTracking().SingleAsync()).ImproveTranscriptionEnabled.ShouldBeTrue();
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    [RequiresTestPostgres]
    public async Task Migration_OnPostgres_ShouldBackfillOneRunPerExistingRecording()
    {
        var connection = TestPostgresDatabases.CreateEmpty();
        var options = new DbContextOptionsBuilder<PostgresAppDbContext>()
            .UseNpgsql(connection, npgsql => npgsql.MigrationsAssembly(typeof(PostgresAppDbContext).Assembly.GetName().Name))
            .Options;
        await using var db = new PostgresAppDbContext(options);
        await db.Database.GetService<IMigrator>().MigrateAsync(BEFORE_POSTGRES);
        var userId = Guid.NewGuid();
        var recordingId = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO "Users" ("Id","Email","Name","State","IsAdmin","CreatedAt") VALUES ({userId},'a@example.test','A','Approved',false,0);
            INSERT INTO "Recordings" ("Id","UserId","SourceKind","SourceName","ExternalId","Title","RecordedAt","RecordedOffsetMinutes","DurationMs","Words","UploadedAt","SendToWebhooks","SpeakersKeepFixes","SpeakersProgress","Engine","PhoneName")
                VALUES ({recordingId},{userId},'Plaud','Pin','x','T',0,0,1,0,5,false,false,0,'whisper-small','Pixel 9');
            """);

        await db.Database.MigrateAsync();

        var run = await db.TranscriptionRuns.AsNoTracking().SingleAsync();
        run.RecordingId.ShouldBe(recordingId);
        run.Source.ShouldBe(TranscriptionRunSource.Backfill);
        run.Engine.ShouldBe("whisper-small");
        run.CreatedAt.UtcTicks.ShouldBe(5);
    }
}
