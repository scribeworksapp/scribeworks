using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>One transcript segment as the phone uploads it.</summary>
public record SegmentInput(
    [param: Range(0, int.MaxValue)] int StartMs,
    [param: Range(0, int.MaxValue)] int EndMs,
    [param: Required] string Text,
    // The line's speaker, 1 to the speakers block's Count, set only with a speakers block (C5).
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Speaker = null,
    // The language the phone heard on this line (2 to 8 letters; LanguagesRules answers 400 with field "segments").
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Language = null);
