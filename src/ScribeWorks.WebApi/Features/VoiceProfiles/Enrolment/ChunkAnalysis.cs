namespace ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;

/// <summary>
/// What the analyser found in one passage part. Reason is its verdict (null = fine; any chunk reason but not_alike, which
/// enrolment decides). Print is the part's voice print, null when the part was turned down.
/// </summary>
public record ChunkAnalysis(int SpeechMs, double LevelDbfs, double ClippedPct, double SnrDb, bool AnotherVoice, string? Reason, float[]? Print);
