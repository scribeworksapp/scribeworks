using ScribeWorks.WebApi.Features.Tags;

namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// The only thing that is sent toward the model (D11): the title, the language, the length and the segments with their
// times and, when the recording has identified speakers, each segment's speaker label (D6). Never audio, never anything else about the recording or the person.
public sealed record TranscriptInput(string Title, string? Language, long DurationMs, IReadOnlyList<TranscriptSegment> Segments, IReadOnlyList<TagOption>? Tags = null);
