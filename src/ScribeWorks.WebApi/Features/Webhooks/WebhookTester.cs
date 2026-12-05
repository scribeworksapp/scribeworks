using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;

namespace ScribeWorks.WebApi.Features.Webhooks;

// Sends a test event to a webhook now.
public interface IWebhookTester
{
    Task<TestResultView> SendAsync(string id, string eventType, CancellationToken ct);
}

[RegisterPerRequest(For = typeof(IWebhookTester))]
public class WebhookTester(IWebhookAccess access) : IWebhookTester
{
    public async Task<TestResultView> SendAsync(string id, string eventType, CancellationToken ct)
    {
        await access.FindAsync(id);
        // S1135 flags the marker below as an error; it stays until test events are sent.
#pragma warning disable S1135
        throw new NotSupportedException(); // TODO: send the test event
#pragma warning restore S1135
    }
}
