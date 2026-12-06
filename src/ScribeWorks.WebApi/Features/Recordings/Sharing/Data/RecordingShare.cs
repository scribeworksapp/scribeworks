namespace ScribeWorks.WebApi.Features.Recordings.Sharing.Data;

// One person's access to one recording. Unique per (RecordingId, UserId). Soft only: RevokedAt, HiddenAt.
public class RecordingShare
{
    public Guid Id { get; set; }

    public Guid RecordingId { get; set; }

    public Guid UserId { get; set; }

    public ShareVia Via { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset? LastOpenedAt { get; set; }

    public DateTimeOffset? HiddenAt { get; set; }

    public DateTimeOffset? RevokedAt { get; set; }
}
