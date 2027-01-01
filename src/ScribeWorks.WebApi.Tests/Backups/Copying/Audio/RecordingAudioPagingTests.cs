using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Tests.Backups.Support;
using ShipLean.Backups;

namespace ScribeWorks.WebApi.Tests.Backups.Copying.Audio;

// More recordings than the source reads at a time. The rows are written directly: hundreds of uploads would be slow, and
// listing needs no audio file.
[TestFixture]
public class RecordingAudioPagingTests
{
    private const int MORE_THAN_TWO_PAGES = 450;

    [Test]
    public async Task List_WhenThereAreMoreRecordingsThanAPage_ShouldGiveEveryKeyOnce()
    {
        using var host = await BackupsTestHost.StartAsync();
        await BackupAudioSwitch.SetAsync(host.Services, includeAudio: true);
        var first = await RecordingUploads.CreateAsync(host.Client);
        var live = new List<string>();
        var deleted = new List<string>();
        await using (var scope = host.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var userId = (await db.Recordings.AsNoTracking().SingleAsync(r => r.Id == first)).UserId;
            for (var i = 0; i < 2 * MORE_THAN_TWO_PAGES; i++)
            {
                var id = Guid.NewGuid();
                var isDeleted = i % 2 == 0;
                (isDeleted ? deleted : live).Add(id.ToString("N"));
                db.Recordings.Add(new Recording
                {
                    Id = id,
                    UserId = userId,
                    SourceName = "Recorder",
                    ExternalId = id.ToString("N"),
                    Title = "Standup",
                    AudioBlobKey = id.ToString("N"),
                    AudioContentType = "audio/mp4",
                    DeletedAt = isDeleted ? host.Clock.GetUtcNow() : null,
                });
            }

            await db.SaveChangesAsync();
        }

        var source = host.Services.GetRequiredService<IBackupFileSource>();
        var listed = await source.ListAsync(CancellationToken.None).Select(file => file.Key).ToListAsync();
        var named = await source.ListDeletedAsync(CancellationToken.None).ToListAsync();

        listed.ShouldBe(live, ignoreOrder: true);
        named.ShouldBe(deleted, ignoreOrder: true);
    }
}
