using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Tells the owner a webhook was turned off (contract H7). The web banner only: there is no email.
public interface IWebhookNotifier
{
    Task TurnedOffAsync(Webhook webhook);
}
