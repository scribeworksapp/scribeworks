namespace ScribeWorks.WebApi.Features.Backups.Contracts;

// One row of the history. State: running, succeeded, failed or removed.
public sealed record BackupRunView(
    Guid Id,
    string StartedLabel,
    string ByLabel,
    string State,
    string StateLabel,
    string TookLabel,
    string DatabaseLabel,
    string AudioLabel,
    string PassphraseLabel,
    string? Note);
