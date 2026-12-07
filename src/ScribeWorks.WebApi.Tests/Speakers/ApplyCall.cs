using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers;

public record ApplyCall(Guid RecordingId, IReadOnlyList<SpeakerTurn> Turns, bool KeepFixes, IReadOnlyList<int?>? SegmentClusters = null);
