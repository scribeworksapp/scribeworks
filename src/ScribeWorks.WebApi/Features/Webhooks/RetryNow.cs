using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Webhooks;

// Tries every waiting retry of a webhook now.
public interface IRetryNow
{
    Task RunAsync(string id, CancellationToken ct);
}

[RegisterPerRequest(For = typeof(IRetryNow))]
public class RetryNow(IWebhookAccess access) : IRetryNow
{
    public async Task RunAsync(string id, CancellationToken ct)
    {
        await access.FindAsync(id);
        // S1135 flags the marker below as an error; it stays until retry-now is built.
#pragma warning disable S1135
        throw new NotSupportedException(); // TODO: try the waiting retries now
#pragma warning restore S1135
    }
}
