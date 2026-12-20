namespace ScribeWorks.WebApi.Features.VoiceProfiles.Data;

// A person's own voice print, made with their consent. It is biometric data, so it is HARD-deleted (never soft-deleted): when the
// person deletes it, when the switch goes off, when it expires and with the account. The audit trail is VoiceEvent, which never
// holds a print. Print is always protected by VoicePrints.
public class VoiceProfile
{
    public const int MODEL_SHA_LENGTH = 64;

    public Guid Id { get; set; }

    // One profile per person.
    public Guid UserId { get; set; }

    public required string ModelSha { get; set; }

    public int Dim { get; set; }

    public required byte[] Print { get; set; }

    public int SpeechMs { get; set; }

    // The Consented event this profile was made under.
    public Guid ConsentId { get; set; }

    public required string ConsentVersion { get; set; }

    // The event in which the person signed for being named in other people's recordings. Null = My recordings only.
    public Guid? SharedConsentId { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
