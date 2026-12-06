using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// transcript.ready: the recording and its transcript.
public static class TranscriptReadyBody
{
    public static JsonObject Build(PayloadInput input)
    {
        var body = PayloadParts.Envelope(input);
        body["recording"] = PayloadParts.RecordingBlock(input);
        body["transcript"] = PayloadParts.TranscriptBlock(input);
        return body;
    }
}
