using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Templates;

namespace ScribeWorks.WebApi.Features.SummaryTemplates;

// Puts the six built-ins in the database when the server starts (D17). A missing one is inserted. An unchanged one is
// refreshed when the code's text has a newer content version, which bumps its version. A changed one is never touched: the
// editor reports updateAvailable for it instead (D18).
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class BuiltInSeeder(IServiceScopeFactory scopes, TimeProvider clock, ILogger<BuiltInSeeder> logger) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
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
                await ReplaceSectionsAsync(db, row.Id, code.Sections.Select(s => (s.Heading, s.Instruction)).ToList(), cancellationToken);
                updated++;
            }
        }

        if (added + updated > 0)
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        logger.LogInformation("Built-in summary templates: {Added} added, {Updated} updated", added, updated);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    // Shared with the service's reset: the stored sections become exactly these.
    public static async Task ReplaceSectionsAsync(AppDbContext db, Guid templateId, IReadOnlyList<(string Heading, string Instruction)> sections, CancellationToken cancellationToken)
    {
        var old = await db.SummaryTemplateSections.Where(s => s.TemplateId == templateId).ToListAsync(cancellationToken);
        db.SummaryTemplateSections.RemoveRange(old);
        // Positions are part of the key, so the new rows are written after the old ones are gone.
        await db.SaveChangesAsync(cancellationToken);
        db.SummaryTemplateSections.AddRange(sections.Select((s, position) => Section(templateId, position, s.Heading, s.Instruction)));
    }

    private static SummaryTemplateSection Section(Guid templateId, int position, string heading, string instruction)
        => new() { TemplateId = templateId, Position = position, Heading = heading, Instruction = instruction };
}
