namespace ScribeWorks.WebApi.Features.Speakers.Contracts;

/// <summary>Consecutive segments of one speaker, joined (K2). StartLabel is StartMs pre-formatted like a transcript line's time.</summary>
public record TimelineBlock(Guid SpeakerId, int StartMs, int EndMs, string StartLabel);
