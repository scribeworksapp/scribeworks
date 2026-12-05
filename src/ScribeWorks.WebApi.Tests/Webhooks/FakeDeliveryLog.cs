using ScribeWorks.WebApi.Features.Webhooks;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// Stands in for IDeliveryLog: returns the detail and page a test sets, and records what it was asked for. A task that needs a
// delivery detail without the real log swaps this in.
public sealed class FakeDeliveryLog : IDeliveryLog
{
    private readonly List<(string WebhookId, string DeliveryId)> _detailCalls = [];

    private readonly List<(string WebhookId, string? Filter, string? EventType, Guid? Recording, string? After)> _pageCalls = [];

    public DeliveryDetailView? Detail { get; set; }

    public DeliveriesPageView? Page { get; set; }

    public IReadOnlyList<(string WebhookId, string DeliveryId)> DetailCalls => _detailCalls;

    public IReadOnlyList<(string WebhookId, string? Filter, string? EventType, Guid? Recording, string? After)> PageCalls => _pageCalls;

    public Task<DeliveriesPageView> PageAsync(string id, string? filter, string? eventType, Guid? recording, string? after)
    {
        _pageCalls.Add((id, filter, eventType, recording, after));
        return Task.FromResult(Page ?? throw new InvalidOperationException("Set Page before the fake is asked for it."));
    }

    public Task<DeliveryDetailView> DetailAsync(string id, string deliveryId)
    {
        _detailCalls.Add((id, deliveryId));
        return Task.FromResult(Detail ?? throw new InvalidOperationException("Set Detail before the fake is asked for it."));
    }
}
