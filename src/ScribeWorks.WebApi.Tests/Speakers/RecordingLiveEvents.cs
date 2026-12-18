using ScribeWorks.WebApi.Features.Live;

namespace ScribeWorks.WebApi.Tests.Speakers;

// An ILiveEvents that remembers what was sent to a person and to the admins, each in order.
public sealed class RecordingLiveEvents : ILiveEvents
{
    private readonly object _lock = new();
    private readonly List<(Guid UserId, LiveEvent Event)> _sent = [];
    private readonly List<LiveEvent> _toAdmins = [];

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

    public IReadOnlyList<LiveEvent> ToAdmins
    {
        get
        {
            lock (_lock)
            {
                return [.. _toAdmins];
            }
        }
    }

    public void Clear()
    {
        lock (_lock)
        {
            _sent.Clear();
            _toAdmins.Clear();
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

    public Task ToAdminsAsync(LiveEvent e, CancellationToken ct = default)
    {
        lock (_lock)
        {
            _toAdmins.Add(e);
        }

        return Task.CompletedTask;
    }
}
