namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>
/// The verdict on one passage part. Reason is a code from <see cref="ChunkReasons"/> and ReasonLabel its words; both are null
/// when the part was accepted. Ready means the parts so far are enough to create the profile.
/// </summary>
public record ChunkResult(
    int Step,
    bool Accepted,
    string? Reason,
    string? ReasonLabel,
    int SpeechMs,
    int TotalSpeechMs,
    int NeededMs,
    int MinimumMs,
    bool Ready);
