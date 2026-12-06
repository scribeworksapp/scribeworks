namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>The three owner-filter totals on the recordings list (C4): the caller's own, shared with them, and both.</summary>
public record OwnerCounts(int Mine, int SharedWithMe, int All);
