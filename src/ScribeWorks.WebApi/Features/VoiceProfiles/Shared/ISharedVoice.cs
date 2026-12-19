using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// A person's choice of where they are named, and their signature for it.
public interface ISharedVoice
{
    // Signs for shared matching with the profile already made. 400 consent_outdated, consent_incomplete, invalid_request; 409
    // voice_profiles_off, shared_matching_off (also for anyone with no earlier signature while the switch is off), no_profile.
    Task<VoiceProfilePage> SignAsync(SharedConsentRequest request);

    // Goes back to My recordings only, with or without taking the names off. Works while the switch is off. 409 voice_profiles_off, no_profile.
    Task<VoiceProfilePage> OwnOnlyAsync(OwnOnlyRequest request);

    // The choice for the person's page; null when voice profiles are off, and when the switch is off for someone who hasn't signed.
    Task<SharedVoiceView?> ViewAsync(Guid userId);
}
