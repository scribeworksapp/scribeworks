using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// recording.deleted: who and what was deleted, and nothing else: no content and no links.
public static class DeletedBody
{
    public static JsonObject Build(PayloadInput input)
    {
        var body = PayloadParts.Envelope(input);
        body["recording"] = new JsonObject
        {
            ["id"] = input.Recording.Id,
            ["title"] = input.Recording.Title,
            ["owner"] = PayloadParts.Person(input.OwnerId, input.OwnerName),
        };
        body["deleted_by"] = PayloadParts.Person(input.DeletedById ?? input.OwnerId, input.DeletedByName ?? input.OwnerName);
        return body;
    }
}
