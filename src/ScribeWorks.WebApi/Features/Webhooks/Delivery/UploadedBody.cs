using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// recording.uploaded: transcript.ready's body plus the audio link (the audio itself is never inlined).
public static class UploadedBody
{
    public static JsonObject Build(PayloadInput input)
    {
        var body = TranscriptReadyBody.Build(input);
        body["audio"] = PayloadParts.AudioBlock(input);
        return body;
    }
}
