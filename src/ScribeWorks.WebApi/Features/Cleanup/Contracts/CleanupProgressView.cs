namespace ScribeWorks.WebApi.Features.Cleanup.Contracts;

/// <summary>How far a running clean-up is: Percent is 0 to 100 and Label is the pill's "Cleaning up 40%" or the banner's "part 2 of 5".</summary>
public record CleanupProgressView(int PartsDone, int PartsTotal, int Percent, string Label);
