using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// Stand-in: the page has no shared choice and the commands refuse, until the real signing replaces this class.
[RegisterPerRequest(For = typeof(ISharedVoice))]
public sealed class SharedVoice : ISharedVoice
{
    public Task<VoiceProfilePage> SignAsync(SharedConsentRequest request) => throw new ConflictException(VoiceErrors.SHARED_OFF);

    public Task<VoiceProfilePage> OwnOnlyAsync(OwnOnlyRequest request) => throw new ConflictException(VoiceErrors.SHARED_OFF);

    public Task<SharedVoiceView?> ViewAsync(Guid userId) => Task.FromResult<SharedVoiceView?>(null);
}
