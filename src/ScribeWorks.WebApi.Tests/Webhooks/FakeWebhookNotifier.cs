using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// Records which webhooks it was told were turned off.
public sealed class FakeWebhookNotifier : IWebhookNotifier
{
    private readonly List<string> _turnedOff = [];

    public IReadOnlyList<string> TurnedOff => _turnedOff;

    public Task TurnedOffAsync(Webhook webhook)
    {
        _turnedOff.Add(webhook.Id);
        return Task.CompletedTask;
    }
}
