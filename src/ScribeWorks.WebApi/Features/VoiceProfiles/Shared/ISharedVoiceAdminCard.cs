using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// The shared matching card of the admin's view. Apart from ISharedVoiceAdmin so the admin view can read it while a change builds the view.
public interface ISharedVoiceAdminCard
{
    // Null while voice profiles are off.
    Task<AdminSharedView?> ViewAsync();
}
