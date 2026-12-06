using ScribeWorks.WebApi.Features.Webhooks.Delivery;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// Replies with scripted results, one per call, in order; Default when the script runs out. Records every call.
public sealed class FakeDeliverySender : IDeliverySender
{
    private readonly Queue<AttemptResult> _script = new();

    public AttemptResult Default { get; set; } = new(true, 200, null, 142);

    private readonly List<(string DeliveryId, bool IsRedelivery)> _calls = [];

    public IReadOnlyList<(string DeliveryId, bool IsRedelivery)> Calls => _calls;

    public void Script(params AttemptResult[] results)
    {
        foreach (var result in results)
        {
            _script.Enqueue(result);
        }
    }

    public Task<AttemptResult> SendAsync(string deliveryId, bool isRedelivery, CancellationToken ct)
    {
        _calls.Add((deliveryId, isRedelivery));
        return Task.FromResult(_script.Count > 0 ? _script.Dequeue() : Default);
    }
}
