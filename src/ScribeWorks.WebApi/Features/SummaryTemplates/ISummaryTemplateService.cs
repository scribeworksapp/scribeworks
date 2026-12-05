using ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;

namespace ScribeWorks.WebApi.Features.SummaryTemplates;

// Everything the templates screens do (C4). Services throw BadRequestException (with the field), NotFoundException or ConflictException.
public interface ISummaryTemplateService
{
    // W14: server templates, then the caller's own.
    Task<TemplatesPageView> ListAsync();

    // The blank W15 editor.
    Task<TemplateEditorView> NewAsync();

    Task<TemplateEditorView> GetAsync(Guid id);

    Task<TemplateEditorView> CreateAsync(SaveTemplateRequest request);

    Task<TemplateEditorView> UpdateAsync(Guid id, SaveTemplateRequest request);

    Task DeleteAsync(Guid id);

    // Puts a changed built-in back to what shipped.
    Task<TemplateEditorView> ResetAsync(Guid id);

    // A personal copy of any template the caller can use.
    Task<TemplateEditorView> DuplicateAsync(Guid id);
}
