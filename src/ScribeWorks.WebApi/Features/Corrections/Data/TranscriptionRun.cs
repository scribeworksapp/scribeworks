namespace ScribeWorks.WebApi.Features.Corrections.Data;

// One transcription of a recording, as the phone reported it. A recording has one row per transcription and a row is never
// updated after it is inserted. It holds no transcript text.
public class TranscriptionRun
{
    public const int DETAIL_MAX = 100;

    public Guid Id { get; set; }

    public Guid RecordingId { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public TranscriptionRunSource Source { get; set; }

    public string? Engine { get; set; }

    public string? PhoneName { get; set; }

    public string? ModelFileVersion { get; set; }

    public string? AppVersion { get; set; }

    public string? OsVersion { get; set; }

    public DateTimeOffset? FinishedAt { get; set; }

    public long? TranscribingMs { get; set; }

    public int? HeatPauses { get; set; }

    public int? BatteryPauses { get; set; }

    public bool? VocabularyHints { get; set; }
}
