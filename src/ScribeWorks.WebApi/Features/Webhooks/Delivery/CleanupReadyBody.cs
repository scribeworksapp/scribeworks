using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// cleanup.ready: the recording, the clean-up mode and whether every part was cleaned ("ready") or some failed ("partial").
// The cleaned text is not sent.
public static class CleanupReadyBody
{
    public const string MODE = "mode";

    public const string STATE = "state";

    public static JsonObject Build(PayloadInput input)
    {
        var body = PayloadParts.Envelope(input);
        body["recording"] = PayloadParts.RecordingBlock(input);
        body["cleanup"] = new JsonObject
        {
            ["mode"] = input.Data?.GetValueOrDefault(MODE),
            ["state"] = input.Data?.GetValueOrDefault(STATE),
        };
        return body;
    }
}
