namespace ScribeWorks.WebApi.Features.Cleanup.Contracts;

/// <summary>C-CL3: the word diff of every cleaned segment, and the legend that names each kind of mark.</summary>
public record ChangesView(IReadOnlyList<ChangesSegmentView> Segments, IReadOnlyList<ChangesLegendView> Legend);
