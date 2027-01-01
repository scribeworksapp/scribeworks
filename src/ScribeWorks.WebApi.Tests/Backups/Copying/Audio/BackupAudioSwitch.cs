using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Backups.Data;

namespace ScribeWorks.WebApi.Tests.Backups.Copying.Audio;

// IncludeAudio as the audio source reads it: on the settings row, which is written directly.
internal static class BackupAudioSwitch
{
    public static async Task SetAsync(IServiceProvider services, bool includeAudio)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = await db.BackupSettings.FindAsync(BackupSettingsRow.ONLY_ID);
        if (row == null)
        {
            row = new BackupSettingsRow { Provider = "folder", Cron = "0 2 * * *", SealedPassphrase = "not read here" };
            db.BackupSettings.Add(row);
        }

        row.IncludeAudio = includeAudio;
        await db.SaveChangesAsync();
    }
}
