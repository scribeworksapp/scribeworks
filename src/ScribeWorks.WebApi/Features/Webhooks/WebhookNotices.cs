using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;

namespace ScribeWorks.WebApi.Features.Webhooks;

// The notices the web banner shows when one of the caller's webhooks was turned off.
public interface IWebhookNotices
{
    Task<NoticesView> ListAsync();

    Task SeenAsync(Guid noticeId);
}

[RegisterPerRequest(For = typeof(IWebhookNotices))]
public class WebhookNotices : IWebhookNotices
{
    // No webhook is turned off until the engine exists, so there is nothing to show yet.
    public Task<NoticesView> ListAsync() => Task.FromResult(new NoticesView([]));

    // S1135 flags the marker below as an error; it stays until notices are stored and marked seen.
#pragma warning disable S1135
    public Task SeenAsync(Guid noticeId) => throw new NotSupportedException(); // TODO: mark the notice seen
#pragma warning restore S1135
}
