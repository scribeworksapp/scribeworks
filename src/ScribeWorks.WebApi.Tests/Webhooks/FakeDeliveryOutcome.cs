using ScribeWorks.WebApi.Features.Webhooks.Delivery;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// Records what it was told and decides nothing.
public sealed class FakeDeliveryOutcome : IDeliveryOutcome
{
    private readonly List<(string DeliveryId, AttemptResult Result, bool IsRedelivery)> _calls = [];

    public IReadOnlyList<(string DeliveryId, AttemptResult Result, bool IsRedelivery)> Calls => _calls;

    public Task AfterAttemptAsync(string deliveryId, AttemptResult result, bool isRedelivery)
    {
        _calls.Add((deliveryId, result, isRedelivery));
        return Task.CompletedTask;
    }
}
