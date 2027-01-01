using ShipLean.Backups;

namespace ScribeWorks.WebApi.Features.Backups.Settings;

// What the package runs from (K4): null when nothing is saved or a saved secret can't be opened.
public sealed class BackupConfigReader(IServiceScopeFactory scopes) : IBackupConfigReader
{
    public async Task<BackupConfig?> ReadAsync(CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var saved = await scope.ServiceProvider.GetRequiredService<BackupSettingsStore>().ReadAsync(cancellationToken);
        return saved?.ToConfig();
    }
}
