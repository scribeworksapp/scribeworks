namespace ScribeWorks.WebApi.Features.VoiceProfiles.Data;

// The audit trail of a person's voice profile. Kept after the profile is gone, and it never holds a print. SwitchedOn and
// SwitchedOff carry the admin's UserId.
public class VoiceEvent
{
    public const int CLIENT_MAX = 80;

    public const int SIGNED_NAME_MAX = 200;

    public const int CONSENT_VERSION_MAX = 40;

    public const int CONSENT_HASH_LENGTH = 64;

    public const int LOCALE_MAX = 35;

    public const int POLICY_URL_MAX = 500;

    public const int PLACES_MAX = 4000;

    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    public VoiceEventKind Kind { get; set; }

    public DateTimeOffset At { get; set; }

    // "web", or the phone's device name.
    public required string Client { get; set; }

    public string? SignedName { get; set; }

    public string? Locale { get; set; }

    public string? ConsentVersion { get; set; }

    public string? ConsentHash { get; set; }

    public string? PolicyUrl { get; set; }

    // Set on a SharedConsented event, and on a Consented event that signed both purposes at once. Places is what the person
    // declared they live and work outside, newline-joined.
    public string? SharedVersion { get; set; }

    public string? SharedHash { get; set; }

    public string? Places { get; set; }
}
