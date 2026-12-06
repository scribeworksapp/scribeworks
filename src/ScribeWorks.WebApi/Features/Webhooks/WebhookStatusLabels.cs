using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Features.Webhooks;

// The status pill of a webhook (H0). Every pill says its status in words, never by colour alone.
public static class WebhookStatusLabels
{
    public const string ACTIVE = "active";

    public const string FAILING = "failing";

    public const string TURNED_OFF = "turnedOff";

    public const string OFF = "off";

    // Off when the owner switched it off; else turned off by the server after too many failures; else failing; else active.
    public static StatusView Of(Webhook webhook)
    {
        if (!webhook.Active)
        {
            return new StatusView(OFF, "Off");
        }
        if (webhook.TurnedOffAt != null)
        {
            return new StatusView(TURNED_OFF, "Turned off");
        }
        return webhook.FailingSince != null ? new StatusView(FAILING, "Failing") : new StatusView(ACTIVE, "Active");
    }
}
