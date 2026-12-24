namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>The error codes of the voice-profile endpoints (V2), as they appear in <c>{ "error": "&lt;code&gt;" }</c>.</summary>
public static class VoiceErrors
{
    public const string PROFILES_OFF = "voice_profiles_off";
    public const string KEYS_MISSING = "voice_keys_missing";
    public const string CONSENT_OUTDATED = "consent_outdated";
    public const string CONSENT_INCOMPLETE = "consent_incomplete";
    public const string CONSENT_UNKNOWN = "consent_unknown";
    public const string BAD_AUDIO = "bad_audio";
    public const string NOT_ENOUGH_SPEECH = "not_enough_speech";
    public const string NO_PROFILE = "no_profile";
    public const string NO_DEVICE_SESSION = "no_device_session";
    public const string SPEAKERS_BUSY = "speakers_busy";
    public const string POLICY_URL_REQUIRED = "policy_url_required";
    public const string CHECKLIST_REQUIRED = "checklist_required";
    public const string CONFIRM_REQUIRED = "confirm_required";
    public const string SHARED_OFF = "shared_matching_off";
    public const string PLACES_REQUIRED = "places_required";
    public const string INVALID_REQUEST = "invalid_request";
}
