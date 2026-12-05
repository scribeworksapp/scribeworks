namespace ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;

// GET /api/summary-templates (C4, W14): server templates (built-in and admin-made), then the person's own. canCreateServer is true for admins.
public sealed record TemplatesPageView(IReadOnlyList<TemplateRowView> Server, IReadOnlyList<TemplateRowView> Yours, bool CanCreateServer);
