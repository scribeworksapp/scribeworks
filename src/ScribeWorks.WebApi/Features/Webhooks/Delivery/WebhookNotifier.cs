using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Stub: nobody is told yet.
[RegisterPerRequest(For = typeof(IWebhookNotifier))]
public sealed class WebhookNotifier : IWebhookNotifier
{
    // S1135 flags the marker below as an error; it stays until the real notifier replaces this class's body.
#pragma warning disable S1135
    // TODO: write the notice the web banner shows
    public Task TurnedOffAsync(Webhook webhook) => Task.CompletedTask;
#pragma warning restore S1135
}
