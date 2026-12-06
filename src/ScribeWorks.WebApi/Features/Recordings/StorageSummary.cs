using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Contracts;

namespace ScribeWorks.WebApi.Features.Recordings;

// Disk use for Settings > Storage (D24): the audio bytes and count over every person's non-deleted recordings, and the free
// space of the drive the blobs live on. The server never expires audio in v1.
public interface IStorageSummary
{
    Task<StorageView> GetAsync();
}

[RegisterPerRequest(For = typeof(IStorageSummary))]
public class StorageSummary(AppDbContext db, IBlobStore blobs) : IStorageSummary
{
    public const string RETENTION = "Audio is kept until its recording is deleted";

    public async Task<StorageView> GetAsync()
    {
        var live = db.Recordings.AsNoTracking().Where(r => r.DeletedAt == null);
        var bytes = await live.SumAsync(r => r.AudioBytes ?? 0);
        var count = await live.CountAsync();
        var free = blobs.FreeBytes();
        var freeLabel = free is null ? "No fixed limit" : $"{WholeSize(free.Value)} free";
        return new StorageView(RecordingLabels.Size(bytes), count, freeLabel, RETENTION);
    }

    private static string WholeSize(long bytes)
    {
        string[] units = ["B", "KB", "MB", "GB", "TB"];
        var value = (double)bytes;
        var unit = 0;
        while (value >= 1024 && unit < units.Length - 1)
        {
            value /= 1024;
            unit++;
        }
        return $"{Math.Round(value).ToString(CultureInfo.InvariantCulture)} {units[unit]}";
    }
}
