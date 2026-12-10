using ScribeWorks.WebApi.Features.VoiceProfiles.Admin;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles;

// Notes whom the app asked to forget, and forgets nothing.
public sealed class RecordingVoiceErasure : IVoiceErasure
{
    private readonly List<Guid> _forgotten = [];

    public IReadOnlyList<Guid> Forgotten
    {
        get
        {
            lock (_forgotten)
            {
                return [.. _forgotten];
            }
        }
    }

    public Task ForgetUserAsync(Guid userId)
    {
        lock (_forgotten)
        {
            _forgotten.Add(userId);
        }

        return Task.CompletedTask;
    }
}
