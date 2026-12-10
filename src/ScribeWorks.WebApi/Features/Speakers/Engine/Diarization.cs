namespace ScribeWorks.WebApi.Features.Speakers.Engine;

/// <summary>What a diarizer finds. Voices is keyed by the turns' Cluster, and is empty unless the caller asked for voices.</summary>
public record Diarization(IReadOnlyList<SpeakerTurn> Turns, IReadOnlyDictionary<int, ClusterVoice> Voices);
