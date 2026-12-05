using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// What a transcript fetch link answers (contract H6, fetch-transcript.json). Snake case, as the event bodies are.
public sealed record FetchedTranscript(
    [property: JsonPropertyName("id")] Guid Id,
    [property: JsonPropertyName("language")] string? Language,
    [property: JsonPropertyName("words")] int Words,
    [property: JsonPropertyName("format")] string Format,
    [property: JsonPropertyName("text")] string Text,
    [property: JsonPropertyName("segments")] IReadOnlyList<FetchedSegment> Segments);
