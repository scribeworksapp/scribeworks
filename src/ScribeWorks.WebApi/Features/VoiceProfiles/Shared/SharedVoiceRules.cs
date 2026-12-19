using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

/// <summary>The one rule for what a person's choice about shared matching means right now.</summary>
public static class SharedVoiceRules
{
    public const string OWN = "own";
    public const string EVERYONE = "everyone";
    public const string PAUSED = "paused";
    public const string NEEDS_CONSENT = "needs_consent";

    /// <summary>
    /// consent is the event the profile's SharedConsentId points to. No consent is own. Another shared version than the current
    /// one, or another policy address than the server's, is needs_consent, and it wins over paused. Otherwise paused while the
    /// switch is off, else everyone.
    /// </summary>
    public static string StateOf(bool switchOn, VoiceEvent? consent, string? currentPolicyUrl)
    {
        if (consent is null)
        {
            return OWN;
        }

        if (consent.SharedVersion != SharedConsentVersion.Current || consent.PolicyUrl != currentPolicyUrl)
        {
            return NEEDS_CONSENT;
        }

        return switchOn ? EVERYONE : PAUSED;
    }

    public static bool Stands(string state) => state is EVERYONE or PAUSED;
}
