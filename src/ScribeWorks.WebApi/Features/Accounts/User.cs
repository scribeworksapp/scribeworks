using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Summaries.Data;

namespace ScribeWorks.WebApi.Features.Accounts;

// A person who has signed in with Google. People are never hard-deleted.
public class User
{
    public Guid Id { get; set; }

    public required string Email { get; set; }

    public required string Name { get; set; }

    public string? PhotoUrl { get; set; }

    public UserState State { get; set; } = UserState.Pending;

    public bool IsAdmin { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    // Their summary default: a fixed template or Detect. Null mode means they haven't chosen, so the server's default applies.
    public SummaryMode? SummaryMode { get; set; }

    public Guid? SummaryTemplateId { get; set; }

    // Their clean-up settings (D4, D1, D2): run after every upload, the mode to run in, and what a recording opens in.
    public bool CleanupAuto { get; set; } = true;

    public CleanupMode CleanupDefaultMode { get; set; } = CleanupMode.Light;

    public CleanupOpenIn CleanupOpenIn { get; set; } = CleanupOpenIn.Clean;

    // When they last used ScribeWorks. Written only by the last-seen helper (and, in tests, by VoiceKit), so voice profiles can
    // expire after a stretch of not being used.
    public DateTimeOffset? LastSeenAt { get; set; }

    // When they joined Help improve transcription (they correct their own transcripts and the corrections are kept for training); null = not joined.
    public DateTimeOffset? ImproveTranscriptionSince { get; set; }
}
