using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// Stand-in: the page has no shared choice, until the real view replaces this class.
[RegisterPerRequest(For = typeof(ISharedVoicePage))]
public sealed class SharedVoicePage : ISharedVoicePage
{
    public Task<SharedVoiceView?> ViewAsync(Guid userId) => Task.FromResult<SharedVoiceView?>(null);
}
