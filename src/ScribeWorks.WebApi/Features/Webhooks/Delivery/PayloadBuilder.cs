using System.Text.Json;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Stub: writes only the envelope (type, id, occurred_at, webhook). The recording and transcript blocks are still to come.
[RegisterPerRequest(For = typeof(IPayloadBuilder))]
public sealed class PayloadBuilder : IPayloadBuilder
{
    private const string SAMPLE_TIME = "2026-12-04T10:53:09Z";

    // S1135 flags the marker below as an error; it stays until the real builder replaces this class's body.
#pragma warning disable S1135
    // TODO: the recording and transcript blocks of each event body
    public Task<string> BuildAsync(RecordingEvent e, Webhook webhook)
        => Task.FromResult(Envelope(e.Type, e.Id, e.OccurredAt.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'"), webhook.Id, webhook.Scope, isTest: false));

    // TODO: a sample body for each event type
    public string Sample(string type, bool includeText) => Envelope(type, "evt_sample", SAMPLE_TIME, "wh_sample", WebhookScope.User, isTest: false);

    // TODO: a made-up recording in the test body
    public string Test(string type, Webhook webhook) => Envelope(type, "evt_test", SAMPLE_TIME, webhook.Id, webhook.Scope, isTest: true);
#pragma warning restore S1135

    private static string Envelope(string type, string id, string occurredAt, string webhookId, WebhookScope scope, bool isTest)
    {
        var body = new Dictionary<string, object>
        {
            ["type"] = type,
            ["id"] = id,
            ["occurred_at"] = occurredAt,
            ["webhook"] = new Dictionary<string, string> { ["id"] = webhookId, ["scope"] = scope.ToString().ToLowerInvariant() },
        };
        if (isTest)
        {
            body["test"] = true;
        }
        return JsonSerializer.Serialize(body);
    }
}
