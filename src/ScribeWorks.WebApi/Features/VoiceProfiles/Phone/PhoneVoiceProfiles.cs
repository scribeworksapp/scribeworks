using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Phone;

// What the owner's own phone downloads. The only place a print leaves the server.
public interface IPhoneVoiceProfile
{
    // have is the version the phone holds, if any.
    Task<PhoneVoiceProfile> GetAsync(string? have);
}

#pragma warning disable S1135 // the plan asks for a plain TODO on every stub
// TODO: answer ready with the usable profile's print, the stamp and the thresholds, and record what the phone holds.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(IPhoneVoiceProfile))]
public sealed class PhoneVoiceProfiles(VoiceGuard guard) : IPhoneVoiceProfile
{
    public async Task<PhoneVoiceProfile> GetAsync(string? have)
        => new(await guard.IsOnAsync() ? VoiceProfileRules.NONE : VoiceProfileRules.OFF, null, null, null, null, null, null);
}
