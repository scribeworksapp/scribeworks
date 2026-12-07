using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// speakers.named: the recording, who changed the name, and the speaker's new label ("Speaker 2" when the name was cleared).
public static class SpeakersNamedBody
{
    public const string SPEAKER_ID = "speaker_id";

    public const string NUMBER = "number";

    public const string NAME = "name";

    public static JsonObject Build(PayloadInput input)
    {
        var data = input.Data;
        var body = PayloadParts.Envelope(input);
        body["recording"] = PayloadParts.RecordingBlock(input);
        body["named_by"] = PayloadParts.Person(input.DeletedById ?? input.OwnerId, input.DeletedByName ?? input.OwnerName);
        body["speaker"] = new JsonObject
        {
            ["id"] = data?.GetValueOrDefault(SPEAKER_ID),
            ["number"] = int.TryParse(data?.GetValueOrDefault(NUMBER), out var number) ? number : null,
            ["name"] = data?.GetValueOrDefault(NAME),
        };
        return body;
    }
}
