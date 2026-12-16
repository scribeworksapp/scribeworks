using ScribeWorks.WebApi.Features.Cleanup.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// The fields of a removed line other than its text, kept as JSON on the removal row so Undo can put the line back (D25, D35).
// The texts are in the row's RawBefore and CleanBefore. ParagraphStart, KeptRaw and Fixes are null for a line with no clean text.
public sealed record RemovedLine(
    long StartMs,
    long EndMs,
    string? Language,
    Guid? MachineSpeakerId,
    Guid? HandSpeakerId,
    bool ParagraphStart,
    bool KeptRaw,
    IReadOnlyList<CleanSegmentFix> Fixes);
