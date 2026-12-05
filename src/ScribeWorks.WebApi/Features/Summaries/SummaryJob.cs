namespace ScribeWorks.WebApi.Features.Summaries;

/// <summary>One unit of summary work. TemplateId is the template a person asked for, null to use their default (a fixed template or Detect).</summary>
public record SummaryJob(Guid RecordingId, SummaryJobReason Reason, Guid? TemplateId = null);
