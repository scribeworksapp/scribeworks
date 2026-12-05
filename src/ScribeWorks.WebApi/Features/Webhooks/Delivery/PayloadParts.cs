using System.Globalization;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// The blocks every event body is made of (contract H6), in snake_case.
public static class PayloadParts
{
    private static readonly JsonSerializerOptions Compact = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    private static readonly JsonSerializerOptions Pretty = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping, WriteIndented = true };

    // ISO 8601 UTC, to the second.
    public static string Time(DateTimeOffset moment) => moment.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);

    // One segment per line.
    public static string TextOf(IEnumerable<RecordingSegment> segments) => string.Join('\n', segments.Select(s => s.Text));

    public static string Write(JsonObject body, bool pretty) => body.ToJsonString(pretty ? Pretty : Compact);

    public static JsonObject Envelope(PayloadInput input)
    {
        var body = new JsonObject
        {
            ["type"] = input.Type,
            ["id"] = input.EventId,
            ["occurred_at"] = Time(input.OccurredAt),
            ["webhook"] = new JsonObject { ["id"] = input.WebhookId, ["scope"] = input.Scope.ToString().ToLowerInvariant() },
        };
        return body;
    }

    public static JsonObject Person(Guid id, string name) => new() { ["id"] = id, ["name"] = name };

    public static JsonObject RecordingBlock(PayloadInput input)
    {
        var recording = input.Recording;
        return new JsonObject
        {
            ["id"] = recording.Id,
            ["title"] = recording.Title,
            ["recorded_at"] = Time(recording.RecordedAt),
            ["duration_s"] = recording.DurationMs / 1000,
            ["source"] = RecordingLabels.Source(recording.SourceKind),
            ["owner"] = Person(input.OwnerId, input.OwnerName),
            ["url"] = $"{input.PublicUrl}/recordings/{recording.Id}",
        };
    }

    public static JsonObject TranscriptBlock(PayloadInput input)
    {
        var block = new JsonObject
        {
            ["id"] = input.TranscriptId,
            ["language"] = input.Recording.Language,
            ["words"] = input.Recording.Words,
        };
        if (input.Text != null)
        {
            block["format"] = "text";
            block["text"] = input.Text;
        }
        else
        {
            block["fetch_url"] = FetchUrl(input, input.TranscriptLink);
            block["fetch_expires_at"] = Time(input.TranscriptLink.ExpiresAt);
        }
        return block;
    }

    // Always a link, even before any audio has arrived: the link answers 404 until it does, and the type and size are null.
    public static JsonObject AudioBlock(PayloadInput input) => new()
    {
        ["content_type"] = input.Recording.AudioContentType,
        ["bytes"] = input.Recording.AudioBytes,
        ["fetch_url"] = FetchUrl(input, input.AudioLink),
        ["fetch_expires_at"] = Time(input.AudioLink.ExpiresAt),
    };

    private static string FetchUrl(PayloadInput input, FetchLink link) => $"{input.PublicUrl}/api/hooks/fetch/{link.Token}";
}
