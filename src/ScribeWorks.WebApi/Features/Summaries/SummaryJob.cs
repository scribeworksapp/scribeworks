namespace ScribeWorks.WebApi.Features.Summaries;

/// <summary>
/// One unit of summary work. TemplateId is the template a person asked for, null to use their default (a fixed template or Detect).
/// RequestedByUserId is the person who pressed the button; null for an upload and for "Summarise all", which nobody asked for one recording at a time.
/// </summary>
public record SummaryJob(Guid RecordingId, SummaryJobReason Reason, Guid? TemplateId = null, Guid? RequestedByUserId = null);
