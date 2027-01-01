namespace ScribeWorks.WebApi.Features.Backups.Contracts;

// One line of what is and isn't in a backup.
public sealed record BackupCoverageView(string Name, bool Included, string Text);
