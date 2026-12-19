using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles;

// Notes whom the app asked to take names off, and answers NamedAsync with what a test set for that person (null when none).
public sealed class RecordingSharedNames : ISharedNames
{
    private readonly List<Guid> _removed = [];
    private readonly Dictionary<Guid, SharedNamedView> _named = [];

    public IReadOnlyList<Guid> Removed
    {
        get
        {
            lock (_removed)
            {
                return [.. _removed];
            }
        }
    }

    public void SetNamed(Guid userId, SharedNamedView view)
    {
        lock (_named)
        {
            _named[userId] = view;
        }
    }

    public Task<SharedNamedView?> NamedAsync(Guid userId)
    {
        lock (_named)
        {
            return Task.FromResult(_named.GetValueOrDefault(userId));
        }
    }

    public Task RemoveAsync(Guid userId)
    {
        lock (_removed)
        {
            _removed.Add(userId);
        }

        return Task.CompletedTask;
    }
}
