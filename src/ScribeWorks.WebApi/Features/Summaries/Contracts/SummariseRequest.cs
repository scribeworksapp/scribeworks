namespace ScribeWorks.WebApi.Features.Summaries.Contracts;

/// <summary>POST /api/recordings/{id}/summary (C2). The body is optional. TemplateId is a template to use, a Detect choice or a pick from the template menu; without it the person's default applies.</summary>
public record SummariseRequest(Guid? TemplateId);
