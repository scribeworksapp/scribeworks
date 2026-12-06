using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Agents.Search;

// A transcript line: At is m:ss (h:mm:ss from an hour) and Url is the recording's link plus ?t=<whole seconds>. SegmentIndex
// is which of the recording's lines it is, so a caller can find the line even when two share a time and text; it is not
// part of the tool's result.
public sealed record SearchLine(
    long StartMs,
    string At,
    string Text,
    string Url,
    string? Speaker = null,
    Guid? SpeakerId = null,
    [property: JsonIgnore] int? SegmentIndex = null);
