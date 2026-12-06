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
        await BuiltInTemplateSeeding.EnsureAsync(db, clock, logger, cancellationToken);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    // Shared with the service's reset: the stored sections become exactly these.
    public static async Task ReplaceSectionsAsync(AppDbContext db, Guid templateId, IReadOnlyList<(string Heading, string Instruction)> sections, CancellationToken cancellationToken)
    {
        var old = await db.SummaryTemplateSections.Where(s => s.TemplateId == templateId).ToListAsync(cancellationToken);
        db.SummaryTemplateSections.RemoveRange(old);
        // Positions are part of the key, so the new rows are written after the old ones are gone.
        await db.SaveChangesAsync(cancellationToken);
        db.SummaryTemplateSections.AddRange(sections.Select((s, position) => new SummaryTemplateSection
        {
            TemplateId = templateId,
            Position = position,
            Heading = s.Heading,
            Instruction = s.Instruction,
        }));
    }
}
