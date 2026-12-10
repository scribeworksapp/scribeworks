using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Admin;

// The admin's switch, policy link and unused-months setting.
public interface IVoiceAdmin
{
    Task<AdminVoiceView> GetAsync();

    Task<AdminVoiceView> SetAsync(AdminVoiceRequest request);
}

#pragma warning disable S1135 // the plan asks for a plain TODO on every stub
// TODO: read and change the switch, policy link and months for real, with the checks, the audit events and the delete on switch-off.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(IVoiceAdmin))]
public sealed class VoiceAdmin : IVoiceAdmin
{
    public Task<AdminVoiceView> GetAsync() => Task.FromResult(new AdminVoiceView(
        false,
        12,
        null,
        [
            "We have published the retention policy above",
            "People here can't be made to create a profile",
            "We've read Voice profiles and the law",
        ],
        "4 people have a voice profile",
        null,
        null,
        true,
        null,
        null,
        VoiceConsentText.LAW_PAGE));

    public Task<AdminVoiceView> SetAsync(AdminVoiceRequest request) => GetAsync();
}
