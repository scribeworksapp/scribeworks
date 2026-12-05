namespace ScribeWorks.WebApi.Features.Summaries.Contracts;

/// <summary>One of the two one-click choices when Detect was not sure: summarise again with this template (POST with TemplateId).</summary>
public record NotSureChoice(Guid TemplateId, string Label);
