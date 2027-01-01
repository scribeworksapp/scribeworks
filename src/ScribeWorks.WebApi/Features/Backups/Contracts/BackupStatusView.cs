namespace ScribeWorks.WebApi.Features.Backups.Contracts;

// Kind: notSetUp, unreadable, running, ok, neverRun, failing or overdue.
public sealed record BackupStatusView(string Kind, string Label, string Text, bool CanRun, string? Notice);
