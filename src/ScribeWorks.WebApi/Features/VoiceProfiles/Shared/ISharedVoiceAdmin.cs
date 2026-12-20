using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// The admin's shared matching switch and list of places.
public interface ISharedVoiceAdmin
{
    // Turns it on, off or changes the places. 400 checklist_required, places_required, invalid_request; 409 voice_profiles_off.
    Task<AdminVoiceView> SetAsync(AdminSharedRequest request);
}
