using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Backups.Support;

namespace ScribeWorks.WebApi.Tests.Backups.Copying.Database;

// People, their recordings and their voice prints, written straight to the database of a host. Every print is the marker
// repeated, so that its bytes can be looked for in a file.
internal static class VoiceSeed
{
    public const string PRINT_MARKER = "voice-print-marker-7f3a91";

    public static byte[] Print { get; } = Encoding.ASCII.GetBytes(string.Concat(Enumerable.Repeat(PRINT_MARKER, 40)));

    // One person with a profile, an enrolment part and a recording.
    public static async Task AddPersonAsync(BackupsTestHost host, string email)
    {
        await new TestUsers(host.Services, BackupsTestHost.ADMIN_EMAIL).AdminAsync(email);
        using var scope = host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await db.Users.SingleAsync(u => u.Email == email);
        var now = host.Clock.GetUtcNow();
        db.VoiceProfiles.Add(new VoiceProfile
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            ModelSha = "model",
            Dim = Print.Length / sizeof(float),
            Print = Print,
            ConsentId = Guid.NewGuid(),
            ConsentVersion = "1",
            CreatedAt = now,
        });
        db.VoiceEnrolmentChunks.Add(Chunk(user.Id, now));
        db.Recordings.Add(Recording(user.Id, now));
        await db.SaveChangesAsync();
    }

    // One more recording and enrolment part for a person who is already there.
    public static async Task AddMoreAsync(BackupsTestHost host, Guid userId)
    {
        using var scope = host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.VoiceEnrolmentChunks.Add(Chunk(userId, host.Clock.GetUtcNow()));
        db.Recordings.Add(Recording(userId, host.Clock.GetUtcNow()));
        await db.SaveChangesAsync();
    }

    private static VoiceEnrolmentChunk Chunk(Guid userId, DateTimeOffset now) =>
        new() { Id = Guid.NewGuid(), UserId = userId, ConsentId = Guid.NewGuid(), Step = 1, Print = Print, CreatedAt = now };

    private static Recording Recording(Guid userId, DateTimeOffset now) => new()
    {
        Id = Guid.NewGuid(),
        UserId = userId,
        SourceName = "Phone",
        ExternalId = Guid.NewGuid().ToString("N"),
        Title = "Weekly sync",
        RecordedAt = now,
        UploadedAt = now,
    };
}
