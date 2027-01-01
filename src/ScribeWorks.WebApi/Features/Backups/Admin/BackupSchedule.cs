using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Backups.Contracts;
using ShipLean.Backups;

namespace ScribeWorks.WebApi.Features.Backups.Admin;

// A cron expression in words with its next three runs. A refused one has neither.
[RegisterPerRequest]
public sealed class BackupSchedule(IBackupCron cron, TimeProvider clock)
{
    private const int SHOWN = 3;

    public BackupScheduleView Describe(string expression, bool enabled)
    {
        var preview = cron.Preview(expression, clock.GetUtcNow(), SHOWN);
        if (!preview.Valid)
        {
            return new BackupScheduleView(false, preview.Error, null, []);
        }
        return new BackupScheduleView(true, null, preview.Description, enabled ? [.. preview.NextRuns.Select(BackupLabels.At)] : []);
    }
}
