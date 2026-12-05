using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;

namespace ScribeWorks.WebApi.Features.Webhooks;

// The webhook lists: the caller's own, the server's (admins), and the count the phone's Settings row shows.
public interface IWebhookLists
{
    Task<WebhooksPageView> MineAsync();

    Task<ServerWebhooksPageView> ServerAsync();

    Task<WebhooksSummaryView> SummaryAsync();
}

[RegisterPerRequest(For = typeof(IWebhookLists))]
public class WebhookLists : IWebhookLists
{
    // S1135 flags the markers below as errors; they stay until the lists are built.
#pragma warning disable S1135
    public Task<WebhooksPageView> MineAsync() => throw new NotSupportedException(); // TODO: the caller's own webhooks

    public Task<ServerWebhooksPageView> ServerAsync() => throw new NotSupportedException(); // TODO: the server's webhooks and turned-off notes

    public Task<WebhooksSummaryView> SummaryAsync() => throw new NotSupportedException(); // TODO: the summary counts
#pragma warning restore S1135
}
