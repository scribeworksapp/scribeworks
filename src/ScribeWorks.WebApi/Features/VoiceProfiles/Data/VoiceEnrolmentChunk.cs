namespace ScribeWorks.WebApi.Features.VoiceProfiles.Data;

// One of the three spoken parts of an enrolment, kept until the profile is made. It holds a (protected) print, so it is
// HARD-deleted, never soft-deleted: when the profile is made, when a part for the same step replaces it, on a new consent, on
// profile delete, on switch-off, on expiry and rejection in the sweep, and after 30 minutes.
public class VoiceEnrolmentChunk
{
    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    public Guid ConsentId { get; set; }

    // 1 to 3.
    public int Step { get; set; }

    public required byte[] Print { get; set; }

    public int SpeechMs { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
