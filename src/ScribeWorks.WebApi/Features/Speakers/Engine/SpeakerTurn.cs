namespace ScribeWorks.WebApi.Features.Speakers.Engine;

/// <summary>One stretch of one voice, found by a diarizer. Cluster is the engine's own label for that voice, only meaningful within one run.</summary>
public record SpeakerTurn(int StartMs, int EndMs, int Cluster);
