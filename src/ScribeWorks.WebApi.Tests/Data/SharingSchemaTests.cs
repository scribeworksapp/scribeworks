using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Tests.Support;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Accounts.Invites.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Data;

namespace ScribeWorks.WebApi.Tests.Data;

// Schema tests: the documented exception to API-only tests, because no route writes these tables yet.
[TestFixture]
public class SharingSchemaTests : ApiTestFixture
{
    [Test]
    [SqliteOnly("Reads sqlite_master and checks a SQLite migration id suffix.")]
    public async Task Migrate_WhenFresh_ShouldCreateInvitesAndRecordingShares()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var tables = await db.Database
            .SqlQueryRaw<string>("SELECT name AS Value FROM sqlite_master WHERE type = 'table'")
            .ToListAsync();
        var indexes = await db.Database
            .SqlQueryRaw<string>("SELECT name AS Value FROM sqlite_master WHERE type = 'index'")
            .ToListAsync();

        new[] { "Invites", "RecordingShares" }.ShouldBeSubsetOf(tables);
        new[] { "IX_Invites_TokenHash", "IX_Invites_Email", "IX_RecordingShares_RecordingId_UserId" }.ShouldBeSubsetOf(indexes);
        (await db.Database.GetAppliedMigrationsAsync()).ShouldContain(m => m.EndsWith("_Sharing"));
    }

    [Test]
    public async Task RecordingShare_WhenSameRecordingAndUserTwice_ShouldViolateUniqueIndex()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var owner = new User { Id = Guid.NewGuid(), Email = $"owner-{Guid.NewGuid():N}@example.com", Name = "Owner" };
        var viewer = new User { Id = Guid.NewGuid(), Email = $"viewer-{Guid.NewGuid():N}@example.com", Name = "Viewer" };
        var recording = NewRecording(owner.Id);
        db.Users.AddRange(owner, viewer);
        db.Recordings.Add(recording);
        db.RecordingShares.Add(NewShare(recording.Id, viewer.Id, ShareVia.Person));
        await db.SaveChangesAsync();

        db.RecordingShares.Add(NewShare(recording.Id, viewer.Id, ShareVia.Link));

        await Should.ThrowAsync<DbUpdateException>(() => db.SaveChangesAsync());
    }

    [Test]
    public async Task Recording_WhenCreatedWithoutLinkScope_ShouldDefaultToPeople()
    {
        var recordingId = Guid.NewGuid();
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var owner = new User { Id = Guid.NewGuid(), Email = $"scope-{Guid.NewGuid():N}@example.com", Name = "Owner" };
        db.Users.Add(owner);
        await db.SaveChangesAsync();

        // Raw insert that leaves LinkScope out, so only the database default can fill it, and the stored text is visible.
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "Recordings" ("Id", "UserId", "SourceKind", "SourceName", "ExternalId", "Title", "RecordedAt",
                "RecordedOffsetMinutes", "DurationMs", "Words", "UploadedAt", "SendToWebhooks", "SpeakersProgress", "SpeakersKeepFixes")
            VALUES ({recordingId}, {owner.Id}, 'Plaud', 'Plaud', 'device-file-1', 'Plaud', 0, 0, 0, 0, 0, {true}, 0, {false})
            """);
        var stored = await db.Database
            .SqlQueryRaw<string>("""SELECT "LinkScope" AS "Value" FROM "Recordings" WHERE "Id" = {0}""", recordingId)
            .SingleAsync();

        stored.ShouldBe("People");
    }

    [Test]
    public async Task Invite_WhenSameTokenHashTwice_ShouldViolateUniqueIndex()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var admin = new User { Id = Guid.NewGuid(), Email = $"admin-{Guid.NewGuid():N}@example.com", Name = "Admin" };
        db.Users.Add(admin);
        db.Invites.Add(NewInvite(admin.Id, $"one-{Guid.NewGuid():N}@example.com", "same-hash"));
        await db.SaveChangesAsync();

        db.Invites.Add(NewInvite(admin.Id, $"two-{Guid.NewGuid():N}@example.com", "same-hash"));

        await Should.ThrowAsync<DbUpdateException>(() => db.SaveChangesAsync());
    }

    [Test]
    public async Task Recording_WhenDeletedWhileItHasAShare_ShouldBeRefusedByForeignKey()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var owner = new User { Id = Guid.NewGuid(), Email = $"owner-{Guid.NewGuid():N}@example.com", Name = "Owner" };
        var viewer = new User { Id = Guid.NewGuid(), Email = $"viewer-{Guid.NewGuid():N}@example.com", Name = "Viewer" };
        var recording = NewRecording(owner.Id);
        db.Users.AddRange(owner, viewer);
        db.Recordings.Add(recording);
        db.RecordingShares.Add(NewShare(recording.Id, viewer.Id, ShareVia.Person));
        await db.SaveChangesAsync();

        await Should.ThrowAsync<Exception>(() =>
            db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM \"Recordings\" WHERE \"Id\" = {recording.Id}"));

        (await db.RecordingShares.CountAsync()).ShouldBe(1);
    }

    private static Invite NewInvite(Guid invitedBy, string email, string tokenHash) => new()
    {
        Id = Guid.NewGuid(),
        Email = email,
        TokenHash = tokenHash,
        InvitedByUserId = invitedBy,
        CreatedAt = new DateTimeOffset(2026, 12, 5, 0, 0, 0, TimeSpan.Zero),
        ExpiresAt = new DateTimeOffset(2026, 12, 12, 0, 0, 0, TimeSpan.Zero),
    };

    private static Recording NewRecording(Guid userId, Guid? id = null) => new()
    {
        Id = id ?? Guid.NewGuid(),
        UserId = userId,
        SourceKind = SourceKind.Plaud,
        SourceName = "Plaud",
        ExternalId = "device-file-1",
        Title = "Plaud · 5 Dec 07:15",
    };

    private static RecordingShare NewShare(Guid recordingId, Guid userId, ShareVia via) => new()
    {
        Id = Guid.NewGuid(),
        RecordingId = recordingId,
        UserId = userId,
        Via = via,
        CreatedAt = new DateTimeOffset(2026, 12, 5, 0, 0, 0, TimeSpan.Zero),
    };
}
