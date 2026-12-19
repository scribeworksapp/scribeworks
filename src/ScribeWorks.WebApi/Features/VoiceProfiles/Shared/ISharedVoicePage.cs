using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// The choice on the person's page. Apart from ISharedVoice so the page can read it while signing builds the page.
public interface ISharedVoicePage
{
    // Null when voice profiles are off, and when the switch is off for someone who hasn't signed.
    Task<SharedVoiceView?> ViewAsync(Guid userId);
}
