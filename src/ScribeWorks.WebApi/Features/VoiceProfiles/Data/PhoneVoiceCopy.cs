namespace ScribeWorks.WebApi.Features.VoiceProfiles.Data;

// What a phone last downloaded: written by every phone download, so the server knows which phones hold a copy of the print.
public class PhoneVoiceCopy
{
    public const int HELD_VERSION_MAX = 100;

    public Guid DeviceSessionId { get; set; }

    // What the phone said it holds, or null when it held nothing.
    public string? HeldVersion { get; set; }

    public DateTimeOffset SyncedAt { get; set; }
}
