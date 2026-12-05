using System.ComponentModel.DataAnnotations;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>One transcript segment as the phone uploads it.</summary>
public record SegmentInput(
    [property: Range(0, int.MaxValue)] int StartMs,
    [property: Range(0, int.MaxValue)] int EndMs,
    [property: Required] string Text);
