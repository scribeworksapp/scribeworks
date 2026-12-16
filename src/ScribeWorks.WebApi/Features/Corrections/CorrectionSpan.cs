namespace ScribeWorks.WebApi.Features.Corrections;

// The changed span of one line: where it starts in the line before the change, and the words before and after.
public readonly record struct CorrectionSpan(int Start, string Before, string After);
