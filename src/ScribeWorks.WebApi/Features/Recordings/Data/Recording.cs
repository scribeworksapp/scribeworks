namespace ScribeWorks.WebApi.Features.Recordings.Data;

// One recording from any source. Unique per user on (SourceKind, ExternalId), deleted or not. Soft delete only: DeletedAt.
public class Recording
{
    public const int TITLE_MAX = 200;

    public const int EXTERNAL_ID_MAX = 200;

    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    public SourceKind SourceKind { get; set; }

    public required string SourceName { get; set; }

    public required string ExternalId { get; set; }

    public required string Title { get; set; }

    // An instant is stored as UTC ticks, so the offset the phone recorded in is kept beside it for the labels.
    public DateTimeOffset RecordedAt { get; set; }

    public int RecordedOffsetMinutes { get; set; }

    public TimeSpan RecordedOffset => TimeSpan.FromMinutes(RecordedOffsetMinutes);

    public long DurationMs { get; set; }

    public string? PhoneName { get; set; }

    public string? Language { get; set; }

    public string? Engine { get; set; }

    public int Words { get; set; }

    public string? AudioBlobKey { get; set; }

    public string? AudioContentType { get; set; }

    public long? AudioBytes { get; set; }

    public DateTimeOffset UploadedAt { get; set; }

    public DateTimeOffset? CopiedAt { get; set; }

    public DateTimeOffset? TranscribedAt { get; set; }

    // False keeps the recording out of every webhook, personal and server.
    public bool SendToWebhooks { get; set; } = true;

    public DateTimeOffset? DeletedAt { get; set; }
}
