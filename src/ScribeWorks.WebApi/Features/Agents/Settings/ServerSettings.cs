namespace ScribeWorks.WebApi.Features.Agents.Settings;

// The one row of server-wide settings (Id = 1). The migration seeds it with agents on.
public class ServerSettings
{
    public const int ROW_ID = 1;

    public int Id { get; set; }

    public bool AgentsEnabled { get; set; }

    public const int VOICE_POLICY_URL_MAX = 500;

    public const int ALLOWED_DOMAINS_MAX = 4000;

    public const int VOICE_UNUSED_MONTHS_DEFAULT = 12;

    // The admin switch for voice profiles (off until an admin turns it on), how many months a profile may go unused before it
    // expires (1 to 24), and the page people read before they consent (an absolute http(s) address, or null).
    public bool VoiceProfilesEnabled { get; set; }

    public int VoiceUnusedMonths { get; set; } = VOICE_UNUSED_MONTHS_DEFAULT;

    public string? VoicePolicyUrl { get; set; }

    public const int SHARED_PLACES_MAX = 4000;

    // The admin switch for naming people who signed in other people's recordings (off by default) and the places whose residents
    // can't sign, newline-joined; null = the default list.
    public bool SharedMatchingEnabled { get; set; }

    public string? SharedMatchingPlaces { get; set; }

    // The sign-up mode ("approval" or "invite_only") and the allowed domains (comma-separated) an admin saved; null = never set.
    public string? SignUpMode { get; set; }

    public string? AllowedDomains { get; set; }

    // The admin's switch for Help improve transcription (on by default) and when an admin last changed it; null = never changed.
    public bool ImproveTranscriptionEnabled { get; set; } = true;

    public DateTimeOffset? ImproveTranscriptionChangedAt { get; set; }

    // The admin switch for server transcription (off until an admin turns it on) and when an admin last changed it.
    public bool ServerTranscriptionEnabled { get; set; }

    public DateTimeOffset? ServerTranscriptionChangedAt { get; set; }

    // The admin switch for hosted speech models, separate from the chat providers (off by default), and when it last changed.
    public bool CloudSpeechAllowed { get; set; }

    public DateTimeOffset? CloudSpeechChangedAt { get; set; }

    // The admin switch for counting which features are used (on by default), and whether an admin has put away the notice
    // that says so.
    public bool FindingsEnabled { get; set; } = true;

    public bool FindingsNoticeSeen { get; set; }
}
