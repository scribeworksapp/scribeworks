namespace ScribeWorks.WebApi.Features.VoiceProfiles.Data;

// This person is never matched in this recording again (colleagues only; the owner's own Declined state stays on the speaker).
public class VoiceDecline
{
    public Guid Id { get; set; }

    public Guid RecordingId { get; set; }

    public Guid UserId { get; set; }

    public DateTimeOffset At { get; set; }
}
