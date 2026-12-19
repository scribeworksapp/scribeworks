using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// The checks and the record that signing for shared matching has in common, whether it comes alone (W6) or with a new profile (W5).
public static class SharedSigning
{
    // 400 consent_outdated for another version; 400 consent_incomplete when either tick is missing.
    public static void RequireSigned(string? version, bool agreed, bool livesOutside)
    {
        if (version != SharedConsentText.Version)
        {
            throw new BadRequestException(VoiceErrors.CONSENT_OUTDATED);
        }

        if (!agreed || !livesOutside)
        {
            throw new BadRequestException(VoiceErrors.CONSENT_INCOMPLETE);
        }
    }

    // While the switch is off only someone who has signed before may sign again (D16, D19).
    public static void RequireMaySign(ServerSettings settings, bool hasSigned)
    {
        if (!settings.SharedMatchingEnabled && !hasSigned)
        {
            throw new ConflictException(VoiceErrors.SHARED_OFF);
        }
    }

    // Writes what a signature records: the version, the hash of the text for this server and the places the person confirmed.
    public static void Stamp(VoiceEvent signature, ServerSettings settings, string serverName)
    {
        var places = SharedPlaces.Parse(settings.SharedMatchingPlaces);
        signature.SharedVersion = SharedConsentText.Version;
        signature.SharedHash = SharedConsentText.Hash(serverName, settings.VoiceUnusedMonths, SharedPlaces.Phrase(places));
        signature.Places = SharedPlaces.Join(places);
    }
}
