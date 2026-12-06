using ScribeWorks.WebApi.Features.Summaries.Data;

namespace ScribeWorks.WebApi.Tests.Summaries;

// A summary row to seed, in any C6 state. Defaults are a Ready summary with no versions; set Versions for history, and the
// last one is current unless CurrentVersion says otherwise. Template columns are snapshots, as in the real row.
public sealed record SummarySpec
{
    public SummaryState State { get; init; } = SummaryState.Ready;

    public SummaryJobReason Reason { get; init; } = SummaryJobReason.Upload;

    public Guid? RequestedTemplateId { get; init; }

    public int? Position { get; init; }

    public int PartsDone { get; init; }

    public int PartsTotal { get; init; }

    public string? Error { get; init; }

    public Guid? TemplateId { get; init; }

    public string? TemplateName { get; init; }

    public int? TemplateVersion { get; init; }

    public bool Detected { get; init; }

    public bool NotSure { get; init; }

    public int? DetectConfidence { get; init; }

    public Guid? DetectTopTemplateId { get; init; }

    public string? DetectTopTemplateName { get; init; }

    public Guid? RequestedByUserId { get; init; }

    public Guid? RunnerUpTemplateId { get; init; }

    public string? RunnerUpTemplateName { get; init; }

    public int? RunnerUpConfidence { get; init; }

    public long? SampleFromMs { get; init; }

    public long? SampleToMs { get; init; }

    public IReadOnlyList<SpecVersion> Versions { get; init; } = [];

    // Null means the last of Versions (or none when there are none).
    public int? CurrentVersion { get; init; }

    // Saved part notes, for resume tests: one entry per finished part.
    public IReadOnlyList<string> PartNotes { get; init; } = [];
}
