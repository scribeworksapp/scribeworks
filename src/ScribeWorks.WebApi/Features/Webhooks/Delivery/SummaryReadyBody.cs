using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// summary.ready: the recording and the name of the template the summary was written from. The summary text is never sent;
// a receiver reads it from the recording's page.
public static class SummaryReadyBody
{
    public const string TEMPLATE = "template";

    public static JsonObject Build(PayloadInput input)
    {
        var body = PayloadParts.Envelope(input);
        body["recording"] = PayloadParts.RecordingBlock(input);
        body["summary"] = new JsonObject { ["template"] = input.Data?.GetValueOrDefault(TEMPLATE) };
        return body;
    }
}
