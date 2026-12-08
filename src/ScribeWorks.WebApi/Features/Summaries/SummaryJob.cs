using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Features.Summaries;

/// <summary>
/// One unit of summary work. TemplateId is the template a person asked for, null to use their default (a fixed template or Detect).
/// RequestedByUserId is the person who pressed the button; null for an upload and for "Summarise all", which nobody asked for one recording at a time.
/// OverrideModel is a Regenerate pick: it is this job's model, with no fallback; null uses the Summary task's.
/// </summary>
public record SummaryJob(Guid RecordingId, SummaryJobReason Reason, Guid? TemplateId = null, Guid? RequestedByUserId = null, ModelRef? OverrideModel = null);
