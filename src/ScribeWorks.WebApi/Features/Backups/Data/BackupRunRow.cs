using ShipLean.Backups;

namespace ScribeWorks.WebApi.Features.Backups.Data;

// One backup run: the package's BackupRun as a row. Rows are never deleted.
public class BackupRunRow
{
    public Guid Id { get; set; }

    public BackupTriggerKind TriggerKind { get; set; }

    public BackupRunState State { get; set; }

    public DateTimeOffset? ScheduledFor { get; set; }

    public DateTimeOffset StartedAt { get; set; }

    public DateTimeOffset? FinishedAt { get; set; }

    public string? RequestedBy { get; set; }

    public int PassphraseGeneration { get; set; }

    public string? DatabaseObjectKey { get; set; }

    public long? DatabaseBytes { get; set; }

    public int? FilesCopied { get; set; }

    public long? FilesBytes { get; set; }

    public int? FilesMissing { get; set; }

    public string? Error { get; set; }

    public DateTimeOffset? PrunedAt { get; set; }

    public required string Host { get; set; }

    public string? DestinationId { get; set; }
}
