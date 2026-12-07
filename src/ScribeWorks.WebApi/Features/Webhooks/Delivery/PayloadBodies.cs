using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Events;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Picks the writer for an event type. A type with no writer yet gets the envelope and the recording block only.
public static class PayloadBodies
{
    public static JsonObject Of(PayloadInput input) => input.Type switch
    {
        EventTypes.RECORDING_UPLOADED => UploadedBody.Build(input),
        EventTypes.TRANSCRIPT_READY => TranscriptReadyBody.Build(input),
        EventTypes.CLEANUP_READY => CleanupReadyBody.Build(input),
        EventTypes.SUMMARY_READY => SummaryReadyBody.Build(input),
        EventTypes.SPEAKERS_NAMED => SpeakersNamedBody.Build(input),
        EventTypes.RECORDING_DELETED => DeletedBody.Build(input),
        _ => WithRecordingOnly(input),
    };

    private static JsonObject WithRecordingOnly(PayloadInput input)
    {
        var body = PayloadParts.Envelope(input);
        body["recording"] = PayloadParts.RecordingBlock(input);
        return body;
    }
}
