namespace ScribeWorks.WebApi.Features.Cleanup.Contracts;

/// <summary>The clean text of one raw segment. Index and StartMs are the raw segment's, so click-to-seek still works.</summary>
public record CleanSegmentView(int Index, long StartMs, string TimeLabel, string Text, bool ParagraphStart, bool KeptRaw, IReadOnlyList<CleanFixView> Fixes);
