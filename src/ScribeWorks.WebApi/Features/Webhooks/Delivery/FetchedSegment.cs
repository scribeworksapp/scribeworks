using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

public sealed record FetchedSegment(
    [property: JsonPropertyName("start_ms")] long StartMs,
    [property: JsonPropertyName("end_ms")] long EndMs,
    [property: JsonPropertyName("text")] string Text);
