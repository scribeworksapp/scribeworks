using ScribeWorks.WebApi.Features.Backups.Contracts;

namespace ScribeWorks.WebApi.Features.Backups.Admin;

// What Settings › Backups asks for (K7). A refused field is a BadRequestException that names it; a run that can't start is a
// ConflictException.
public interface IBackupsAdmin
{
    Task<BackupsPageView> PageAsync(CancellationToken cancellationToken);

    Task<BackupsPageView> SaveAsync(BackupSettingsRequest request, CancellationToken cancellationToken);

    Task<BackupTestView> TestAsync(BackupTestRequest request, CancellationToken cancellationToken);

    Task<BackupsPageView> RunNowAsync(CancellationToken cancellationToken);

    Task<BackupScheduleView> PreviewScheduleAsync(string? cron, CancellationToken cancellationToken);
}
