using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Templates;

namespace ScribeWorks.WebApi.Features.SummaryTemplates;

// The templates a person can use (D13): every server template (built-in or admin-made) and their own, never anyone else's.
// Menu order: built-ins in the order of the code, then other server templates, then the person's own.
[RegisterPerRequest(For = typeof(ITemplateCatalog))]
public sealed class TemplateCatalog(AppDbContext db) : ITemplateCatalog
{
    public async Task<IReadOnlyList<TemplateSpec>> UsableByAsync(Guid userId, CancellationToken cancellationToken)
    {
        var rows = await db.SummaryTemplates.AsNoTracking()
            .Where(t => t.Scope == SummaryTemplateScope.Server || t.OwnerUserId == userId)
            .ToListAsync(cancellationToken);
        var ordered = rows
            .OrderBy(t => t.Scope == SummaryTemplateScope.Server ? 0 : 1)
            .ThenBy(t => t.BuiltInKey == null ? 1 : 0)
            .ThenBy(t => t.SortOrder)
            .ThenBy(t => t.CreatedAt)
            .ThenBy(t => t.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();
        return await SpecsAsync(ordered, cancellationToken);
    }

    public async Task<TemplateSpec?> FindAsync(Guid templateId, Guid userId, CancellationToken cancellationToken)
    {
        var row = await db.SummaryTemplates.AsNoTracking()
            .SingleOrDefaultAsync(t => t.Id == templateId && (t.Scope == SummaryTemplateScope.Server || t.OwnerUserId == userId), cancellationToken);
        return row == null ? null : (await SpecsAsync([row], cancellationToken))[0];
    }

    public async Task<TemplateSpec> GetGeneralAsync(CancellationToken cancellationToken)
    {
        var row = await db.SummaryTemplates.AsNoTracking().SingleAsync(t => t.BuiltInKey == BuiltInTemplates.GENERAL, cancellationToken);
        return (await SpecsAsync([row], cancellationToken))[0];
    }

    private async Task<IReadOnlyList<TemplateSpec>> SpecsAsync(IReadOnlyList<SummaryTemplate> rows, CancellationToken cancellationToken)
    {
        var ids = rows.Select(r => r.Id).ToList();
        var sections = (await db.SummaryTemplateSections.AsNoTracking().Where(s => ids.Contains(s.TemplateId)).ToListAsync(cancellationToken))
            .GroupBy(s => s.TemplateId)
            .ToDictionary(g => g.Key, g => g.OrderBy(s => s.Position).Select(s => new TemplateSection(s.Heading, s.Instruction)).ToList());
        return [.. rows.Select(r => new TemplateSpec(r.Id, r.Name, r.Version, r.WhenToUse, r.Instructions, r.InDetect, sections.GetValueOrDefault(r.Id) ?? []))];
    }
}
