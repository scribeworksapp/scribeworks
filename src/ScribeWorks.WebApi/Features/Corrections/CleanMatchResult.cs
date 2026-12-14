using ScribeWorks.WebApi.Features.Cleanup.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// The two lines after a correction (no clean line and no clean span when the recording has no clean text), the vocabulary fixes that are left, and the changed span in each line.
public sealed record CleanMatchResult(
    string NewRaw,
    string? NewClean,
    IReadOnlyList<CleanSegmentFix> NewFixes,
    CorrectionSpan RawSpan,
    CorrectionSpan? CleanSpan);
