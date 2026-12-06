using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// Returns the bodies a test sets and records what it was asked for. Body is used when no body is set for the type.
public sealed class FakePayloadBuilder : IPayloadBuilder
{
    private readonly Dictionary<string, string> _bodies = [];

    public string Body { get; set; } = "{}";

    private readonly List<(RecordingEvent Event, string WebhookId)> _built = [];
    private readonly List<(string Type, bool IncludeText)> _samples = [];
    private readonly List<(string Type, string WebhookId)> _tests = [];

    public IReadOnlyList<(RecordingEvent Event, string WebhookId)> Built => _built;

    public IReadOnlyList<(string Type, bool IncludeText)> Samples => _samples;

    public IReadOnlyList<(string Type, string WebhookId)> Tests => _tests;

    public void SetBody(string type, string body) => _bodies[type] = body;

    public Task<string> BuildAsync(RecordingEvent e, Webhook webhook)
    {
        _built.Add((e, webhook.Id));
        return Task.FromResult(BodyOf(e.Type));
    }

    public string Sample(string type, bool includeText)
    {
        _samples.Add((type, includeText));
        return BodyOf(type);
    }

    public string Test(string type, Webhook webhook)
    {
        _tests.Add((type, webhook.Id));
        return BodyOf(type);
    }

    private string BodyOf(string type) => _bodies.GetValueOrDefault(type, Body);
}
