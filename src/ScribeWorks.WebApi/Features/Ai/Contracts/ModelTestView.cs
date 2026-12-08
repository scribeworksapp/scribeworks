namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>The reply to Test (W10).</summary>
public record ModelTestView(string AnsweredLabel, string UsageLabel, IReadOnlyList<ModelTestSectionView> Sections, string Note);
