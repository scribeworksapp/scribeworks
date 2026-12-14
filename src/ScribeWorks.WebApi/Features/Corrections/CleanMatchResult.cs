using ScribeWorks.WebApi.Features.Cleanup.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// The changed span of one line: where it starts in the line before the change, and the words before and after.
public readonly record struct CorrectionSpan(int Start, string Before, string After);

// The two lines after a correction, the vocabulary fixes that are left, and the changed span in each line.
public sealed record CleanMatchResult(
    string NewRaw,
    string NewClean,
    IReadOnlyList<CleanSegmentFix> NewFixes,
    CorrectionSpan RawSpan,
    CorrectionSpan CleanSpan);
