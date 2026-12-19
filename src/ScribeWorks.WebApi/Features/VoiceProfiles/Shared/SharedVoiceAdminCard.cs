using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// Stand-in: the admin has no shared card, until the real card replaces this class.
[RegisterPerRequest(For = typeof(ISharedVoiceAdminCard))]
public sealed class SharedVoiceAdminCard : ISharedVoiceAdminCard
{
    public Task<AdminSharedView?> ViewAsync() => Task.FromResult<AdminSharedView?>(null);
}
