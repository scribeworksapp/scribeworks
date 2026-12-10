namespace ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;

/// <summary>
/// What the analyser found in one passage part. Reason is its verdict (null = fine; any chunk reason but not_alike, which
/// enrolment decides). Print is the part's voice print, null when the part was turned down.
/// </summary>
#pragma warning disable AG0018, AG0020 // a print is a float[] by contract, and "turned down" is a null print
public record ChunkAnalysis(int SpeechMs, double LevelDbfs, double ClippedPct, double SnrDb, bool AnotherVoice, string? Reason, float[]? Print);
