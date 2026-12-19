using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// Stand-in: nobody has been named and removing refuses, until the real service replaces this class.
[RegisterPerRequest(For = typeof(ISharedNames))]
public sealed class SharedNames : ISharedNames
{
    public Task<SharedNamedView?> NamedAsync(Guid userId) => Task.FromResult<SharedNamedView?>(null);

    public Task RemoveAsync(Guid userId) => throw new ConflictException(VoiceErrors.SHARED_OFF);
}
