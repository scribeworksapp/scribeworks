using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Templates;

namespace ScribeWorks.WebApi.Features.SummaryTemplates;

public static class BuiltInTemplateSeeding
{
    public static async Task EnsureAsync(
        AppDbContext db,
        TimeProvider clock,
        ILogger logger,
        CancellationToken cancellationToken)
    {
        var sync = BuiltInTemplateSeedingStartup.TestSynchronization;
        if (sync != null)
        {
            await sync.EnterSeedAsync(cancellationToken);
            try
            {
                await EnsureCoreAsync(db, clock, logger, cancellationToken);
            }
            finally
            {
                sync.ExitSeed();
            }

            return;
        }

        await EnsureCoreAsync(db, clock, logger, cancellationToken);
    }

    private static async Task EnsureCoreAsync(
        AppDbContext db,
        TimeProvider clock,
        ILogger logger,
        CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow();
        var rows = await db.SummaryTemplates.Where(t => t.BuiltInKey != null).ToDictionaryAsync(t => t.BuiltInKey!, cancellationToken);
        var added = 0;
        var updated = 0;
        for (var order = 0; order < BuiltInTemplates.All.Count; order++)
        {
            var code = BuiltInTemplates.All[order];
            if (!rows.TryGetValue(code.Key, out var row))
            {
                var template = new SummaryTemplate
                {
                    Id = Guid.NewGuid(),
                    Scope = SummaryTemplateScope.Server,
                    BuiltInKey = code.Key,
                    BuiltInContentVersion = code.ContentVersion,
                    Name = code.Name,
                    WhenToUse = code.WhenToUse,
                    Instructions = code.Instructions,
                    InDetect = code.InDetect,
                    SortOrder = order,
                    CreatedAt = now,
                    UpdatedAt = now,
                };
                db.SummaryTemplates.Add(template);
                db.SummaryTemplateSections.AddRange(code.Sections.Select((s, position) => Section(template.Id, position, s.Heading, s.Instruction)));
                added++;
            }
            else if (!row.Changed && code.ContentVersion > row.BuiltInContentVersion)
            {
                row.Name = code.Name;
                row.WhenToUse = code.WhenToUse;
                row.Instructions = code.Instructions;
                row.InDetect = code.InDetect;
                row.BuiltInContentVersion = code.ContentVersion;
                row.Version++;
                row.UpdatedAt = now;
                await BuiltInSeeder.ReplaceSectionsAsync(db, row.Id, code.Sections.Select(s => (s.Heading, s.Instruction)).ToList(), cancellationToken);
                updated++;
            }
        }

        if (added + updated > 0)
        {
            await db.SaveChangesAsync(cancellationToken);
        }

        logger.LogInformation("Built-in summary templates: {Added} added, {Updated} updated", added, updated);
    }

    private static SummaryTemplateSection Section(Guid templateId, int position, string heading, string instruction)
        => new() { TemplateId = templateId, Position = position, Heading = heading, Instruction = instruction };
}