using System.ComponentModel.DataAnnotations;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>One transcript segment as the phone uploads it.</summary>
public record SegmentInput(
    [param: Range(0, int.MaxValue)] int StartMs,
    [param: Range(0, int.MaxValue)] int EndMs,
    [param: Required] string Text);
