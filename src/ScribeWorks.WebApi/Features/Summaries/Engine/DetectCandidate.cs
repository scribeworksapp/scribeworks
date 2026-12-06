namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// A template Detect may choose, judged on WhenToUse alone.
public sealed record DetectCandidate(Guid TemplateId, string Name, string WhenToUse);
