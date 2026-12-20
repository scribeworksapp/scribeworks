using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Features.Speakers.Data;

// One person found in a recording. Soft delete only: a merge sets MergedIntoId, a removal sets RemovedAt, and the row stays so
// Number is never reused.
public class Speaker
{
    public const int NAME_MAX = 100;

    public Guid Id { get; set; }

    public Guid RecordingId { get; set; }

    // 1-based, unique per recording.
    public int Number { get; set; }

    public string? Name { get; set; }

    public Guid? MergedIntoId { get; set; }

    public DateTimeOffset? RemovedAt { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    // How this speaker relates to a voice profile: the recording owner's, or with VoiceUserId set a colleague's who signed for
    // shared matching. Only those prints are ever compared, and per-speaker voices are never stored. The score is that person's
    // (or, for a phone hint, the phone's).
    public VoiceMatch VoiceMatch { get; set; }

    public double? VoiceScore { get; set; }

    public string? VoiceModelSha { get; set; }

    // Set only for a match with a colleague who signed for shared matching. Null with Matched means the owner.
    public Guid? VoiceUserId { get; set; }

    public void ClearVoice()
    {
        VoiceMatch = VoiceMatch.None;
        VoiceScore = null;
        VoiceModelSha = null;
        VoiceUserId = null;
    }
}
