using ScribeWorks.WebApi.Features.Speakers.Contracts;

namespace ScribeWorks.WebApi.Features.Speakers;

/// <summary>What the recording view needs about speakers: the block, and the effective speaker of each segment by its Index.</summary>
public record SpeakersResult(SpeakersView Speakers, IReadOnlyDictionary<int, Guid?> SpeakerOfSegment);
