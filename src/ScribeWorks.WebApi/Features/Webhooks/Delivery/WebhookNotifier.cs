using Agoda.IoC.Core;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Tells the owner a webhook was turned off, with a notice the web shows on every page until it is marked seen. A server
// webhook's owner is the admin who added it.
[RegisterPerRequest(For = typeof(IWebhookNotifier))]
public sealed class WebhookNotifier(AppDbContext db, TimeProvider clock) : IWebhookNotifier
{
    public async Task TurnedOffAsync(Webhook webhook)
    {
        var host = Uri.TryCreate(webhook.Url, UriKind.Absolute, out var url) ? url.Host : webhook.Url;
        db.WebhookNotices.Add(new WebhookNotice
        {
            Id = Guid.CreateVersion7(),
            UserId = webhook.OwnerId,
            WebhookId = webhook.Id,
            Title = $"A webhook was turned off: {webhook.Name}",
            Text = $"10 deliveries in a row failed ({webhook.TurnedOffReason}). Nothing more will be sent to {host} until you turn it on again.",
            CreatedAt = clock.GetUtcNow(),
        });
        await db.SaveChangesAsync();
    }
}
