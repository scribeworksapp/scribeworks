using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Data;

namespace ScribeWorks.WebApi.Tests.Data;

// Schema tests: the documented exception to API-only tests, because no route writes these tables yet.
[TestFixture]
public class SharingSchemaTests : ApiTestFixture
{
    [Test]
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
        var owner = new User { Id = Guid.NewGuid(), Email = "owner@example.com", Name = "Owner" };
        var viewer = new User { Id = Guid.NewGuid(), Email = "viewer@example.com", Name = "Viewer" };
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
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var owner = new User { Id = Guid.NewGuid(), Email = "scope@example.com", Name = "Owner" };
            db.Users.Add(owner);
            db.Recordings.Add(NewRecording(owner.Id, recordingId));
            await db.SaveChangesAsync();
        }

        using var readScope = Factory.Services.CreateScope();
        var readDb = readScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var stored = await readDb.Recordings.AsNoTracking().SingleAsync(r => r.Id == recordingId);

        stored.LinkScope.ShouldBe(LinkScope.People);
    }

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
