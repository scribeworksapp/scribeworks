using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Features.VoiceProfiles;

/// <summary>
/// The one rule for whether a stored profile can be used (V2 "States"). Matching, the phone download and the page all ask it, so
/// they never disagree.
/// </summary>
public static class VoiceProfileRules
{
    public const string OFF = "off";
    public const string NONE = "none";
    public const string READY = "ready";
    public const string NEEDS_REMAKE = "needs_remake";
    public const string NEEDS_CONSENT = "needs_consent";

    /// <summary>The page's remakeLabel when the profile was made with another model.</summary>
    public const string ModelChangedLabel = "ScribeWorks now uses a new voice model, so make your profile again.";

    /// <summary>The page's remakeLabel when the stored print can't be read (the voice key folder was lost or isn't shared).</summary>
    public const string KeysLostLabel = "The server can't read your voice profile any more, so make it again.";

    /// <summary>
    /// ready, needs_consent or needs_remake. needs_consent wins when both apply, because making a profile again starts at consent.
    /// consentPolicyUrl is the policy URL on the profile's Consented event.
    /// </summary>
    public static string StateOf(
        VoiceProfile profile,
        string? consentPolicyUrl,
        string? currentPolicyUrl,
        string currentConsentVersion,
        string modelSha,
        bool printReadable)
    {
        if (profile.ConsentVersion != currentConsentVersion || consentPolicyUrl != currentPolicyUrl)
        {
            return NEEDS_CONSENT;
        }

        return profile.ModelSha != modelSha || !printReadable ? NEEDS_REMAKE : READY;
    }

    public static bool IsUsable(string state) => state == READY;
}
