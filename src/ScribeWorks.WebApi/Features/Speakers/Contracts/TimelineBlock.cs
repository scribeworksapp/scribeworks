namespace ScribeWorks.WebApi.Features.Speakers.Contracts;

/// <summary>Consecutive segments of one speaker, joined (K2).</summary>
public record TimelineBlock(Guid SpeakerId, int StartMs, int EndMs);
