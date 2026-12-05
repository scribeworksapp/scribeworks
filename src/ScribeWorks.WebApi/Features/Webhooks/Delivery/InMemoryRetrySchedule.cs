namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// The schedule for one instance. Retries are also in the delivery log (Retrying and NextTryAt), which is how they come back
// after a restart.
public sealed class InMemoryRetrySchedule : IRetrySchedule
{
    private readonly Dictionary<string, DateTimeOffset> _due = [];
    private readonly Lock _lock = new();

    public Task ScheduleAsync(string deliveryId, DateTimeOffset dueAt)
    {
        lock (_lock)
        {
            _due[deliveryId] = dueAt;
        }
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<string>> TakeDueAsync(DateTimeOffset now)
    {
        lock (_lock)
        {
            var taken = _due.Where(pair => pair.Value <= now).OrderBy(pair => pair.Value).Select(pair => pair.Key).ToList();
            foreach (var id in taken)
            {
                _due.Remove(id);
            }
            return Task.FromResult<IReadOnlyList<string>>(taken);
        }
    }

    public Task<bool> RemoveAsync(string deliveryId)
    {
        lock (_lock)
        {
            return Task.FromResult(_due.Remove(deliveryId));
        }
    }
}
