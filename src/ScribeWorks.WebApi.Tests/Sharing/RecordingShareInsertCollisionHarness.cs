namespace ScribeWorks.WebApi.Tests.Sharing;

// Arms RecordingShareInsertCollisionInterceptor for one (recording, user) pair.
public sealed class RecordingShareInsertCollisionHarness
{
    public Guid? RecordingId { get; set; }

    public Guid? UserId { get; set; }

    public Guid SeededShareId { get; set; }

    public DateTimeOffset? SeededCreatedAt { get; set; }

    public DateTimeOffset? SeededLastOpenedAt { get; set; }

    public DateTimeOffset? SeededHiddenAt { get; set; }

    public bool Fired { get; set; }

    public bool IsArmed(Guid recordingId, Guid userId)
        => RecordingId == recordingId && UserId == userId;

    public void Reset()
    {
        RecordingId = null;
        UserId = null;
        SeededShareId = Guid.Empty;
        SeededCreatedAt = null;
        SeededLastOpenedAt = null;
        SeededHiddenAt = null;
        Fired = false;
    }
}