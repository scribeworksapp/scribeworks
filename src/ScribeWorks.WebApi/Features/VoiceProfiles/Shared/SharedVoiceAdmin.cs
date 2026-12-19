using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// Stand-in: the admin has no shared card and the switch refuses, until the real admin service replaces this class.
[RegisterPerRequest(For = typeof(ISharedVoiceAdmin))]
public sealed class SharedVoiceAdmin : ISharedVoiceAdmin
{
    public Task<AdminSharedView?> ViewAsync() => Task.FromResult<AdminSharedView?>(null);

    public Task<AdminVoiceView> SetAsync(AdminSharedRequest request) => throw new ConflictException(VoiceErrors.SHARED_OFF);
}
