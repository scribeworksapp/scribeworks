using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Webhooks;

// The checks on a webhook's form (H3), in the order the person meets them: name, address, events. Each failure is a
// sentence the web shows as it is.
public interface IWebhookInputChecks
{
    // The cleaned-up input (trimmed name and URL, events in the picker's order, no repeats), or a BadRequestException.
    Task<CheckedWebhookInput> CheckAsync(WebhookInputRequest input, WebhookScope scope);
}

public sealed record CheckedWebhookInput(string Name, string Url, string Events);

[RegisterSingleton(For = typeof(IWebhookInputChecks))]
public sealed class WebhookInputChecks(IAddressRules addressRules) : IWebhookInputChecks
{
    public const string NAME_MISSING = "Give the webhook a name.";

    public const string NAME_TOO_LONG = "The name can be at most 80 characters.";

    public const string NO_EVENTS = "Pick at least one event.";

    public const string UNKNOWN_EVENT = "That isn't an event ScribeWorks sends.";

    public async Task<CheckedWebhookInput> CheckAsync(WebhookInputRequest input, WebhookScope scope)
    {
        var name = (input.Name ?? "").Trim();
        if (name.Length == 0)
        {
            throw new BadRequestException(NAME_MISSING);
        }
        if (name.Length > Webhook.NAME_MAX)
        {
            throw new BadRequestException(NAME_TOO_LONG);
        }

        var url = (input.Url ?? "").Trim();
        var problem = url.Length > Webhook.URL_MAX ? AddressRules.NOT_A_URL : await addressRules.ProblemAsync(url, scope);
        if (problem != null)
        {
            throw new BadRequestException(problem);
        }

        var picked = input.Events ?? [];
        if (picked.Count == 0)
        {
            throw new BadRequestException(NO_EVENTS);
        }
        if (picked.Any(type => !EventTypes.All.Contains(type)))
        {
            throw new BadRequestException(UNKNOWN_EVENT);
        }

        return new CheckedWebhookInput(name, url, string.Join(',', EventTypes.All.Where(picked.Contains)));
    }
}
