namespace ScribeWorks.WebApi.Features.Summaries.Data;

// A recording's summary: one row per recording, made when the first job is queued. It holds the running job, the Detect
// result, and which version is current. The template columns name what the job in hand uses; they are snapshots, not keys,
// so deleting a template never changes a summary (D19). Versions keep their own copy of the template's name and version.
public class Summary
{
    public Guid RecordingId { get; set; }

    public SummaryState State { get; set; }

    public SummaryJobReason Reason { get; set; }

    // The template a person asked for (a pick, a Detect choice). Null: use the person's default.
    public Guid? RequestedTemplateId { get; set; }

    public DateTimeOffset QueuedAt { get; set; }

    // 1-based place in the queue while Queued, null otherwise.
    public int? Position { get; set; }

    public DateTimeOffset? StartedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }

    public int? CurrentVersionNumber { get; set; }

    // The highest version number ever written, so numbers are never reused.
    public int LatestVersionNumber { get; set; }

    public Guid? TemplateId { get; set; }

    public string? TemplateName { get; set; }

    public int? TemplateVersion { get; set; }

    // True when Detect chose the template (the label says "detected").
    public bool Detected { get; set; }

    public bool NotSure { get; set; }

    public int? DetectConfidence { get; set; }

    public Guid? RunnerUpTemplateId { get; set; }

    public string? RunnerUpTemplateName { get; set; }

    public int? RunnerUpConfidence { get; set; }

    public long? SampleFromMs { get; set; }

    public long? SampleToMs { get; set; }

    public int PartsDone { get; set; }

    public int PartsTotal { get; set; }

    // Plain words for a Failed summary; null otherwise.
    public string? Error { get; set; }
}
