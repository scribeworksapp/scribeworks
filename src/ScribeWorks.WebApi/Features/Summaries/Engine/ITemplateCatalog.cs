namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// The templates a person can use: server ones and their own. UsableBy returns them in menu order.
public interface ITemplateCatalog
{
    Task<IReadOnlyList<TemplateSpec>> UsableByAsync(Guid userId, CancellationToken cancellationToken);

    // Null when the template doesn't exist or the person can't use it.
    Task<TemplateSpec?> FindAsync(Guid templateId, Guid userId, CancellationToken cancellationToken);

    // The fallback built-in (key "general").
    Task<TemplateSpec> GetGeneralAsync(CancellationToken cancellationToken);
}
