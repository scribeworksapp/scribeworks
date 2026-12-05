namespace ScribeWorks.WebApi.Features.SummarySettings.Contracts;

// W16: the person's default. Mode is detect or fixed; templateId and templateName are set only for fixed; templates are everything they can pick.
public sealed record YourDefaultView(string Mode, Guid? TemplateId, string? TemplateName, IReadOnlyList<DefaultChoiceView> Templates);
