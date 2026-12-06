using ScribeWorks.WebApi.Features.Live;

namespace ScribeWorks.WebApi.Tests.Speakers;

// An ILiveEvents that remembers what was sent to a person, in order.
public sealed class RecordingLiveEvents : ILiveEvents
{
    private readonly object _lock = new();
    private readonly List<(Guid UserId, LiveEvent Event)> _sent = [];

    public IReadOnlyList<(Guid UserId, LiveEvent Event)> Sent
    {
        get
        {
            lock (_lock)
            {
                return [.. _sent];
            }
        }
    }

    public Task ToPersonAsync(Guid userId, LiveEvent e, CancellationToken ct = default)
    {
        lock (_lock)
        {
            _sent.Add((userId, e));
        }

        return Task.CompletedTask;
    }

    public Task ToAdminsAsync(LiveEvent e, CancellationToken ct = default) => Task.CompletedTask;
}
