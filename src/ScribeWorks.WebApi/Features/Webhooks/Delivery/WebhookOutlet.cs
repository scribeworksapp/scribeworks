using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Events;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Stub: the webhook outlet of the event bus does nothing yet.
[RegisterPerRequest(For = typeof(IEventOutlet))]
public sealed class WebhookOutlet : IEventOutlet
{
    public string Name => "webhooks";

    // S1135 flags the marker below as an error; it stays until the real outlet replaces this class's body.
#pragma warning disable S1135
    // TODO: write a delivery for each matching webhook and send it
    public Task HandleAsync(RecordingEvent e, CancellationToken ct) => Task.CompletedTask;
#pragma warning restore S1135
}
