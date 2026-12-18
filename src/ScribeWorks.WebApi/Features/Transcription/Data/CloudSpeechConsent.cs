namespace ScribeWorks.WebApi.Features.Transcription.Data;

// A person's consent to send their meeting audio to one hosted provider. One row per person and provider.
public class CloudSpeechConsent
{
    public Guid UserId { get; set; }

    public Guid ProviderId { get; set; }

    public DateTimeOffset At { get; set; }
}
