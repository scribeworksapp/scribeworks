using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Templates;

namespace ScribeWorks.WebApi.Tests.Summaries;

// Writes the template and summary rows that only the seeder or the worker produce, through AppDbContext. One of the allowed
// database exceptions (see ApiTestFixture). Recordings are made through the API; Summary needs one to exist.
public sealed class SummarySeed(IServiceProvider services, TimeProvider clock)
{
    // Writes one template and its sections and returns its id.
    public async Task<Guid> TemplateAsync(TemplateSpecRow spec)
    {
        var now = clock.GetUtcNow();
        var template = new SummaryTemplate
        {
            Id = Guid.NewGuid(),
            Scope = spec.Scope,
            OwnerUserId = spec.OwnerUserId,
            BuiltInKey = spec.BuiltInKey,
            BuiltInContentVersion = spec.BuiltInContentVersion,
            Name = spec.Name,
            WhenToUse = spec.WhenToUse,
            Instructions = spec.Instructions,
            InDetect = spec.InDetect,
            Version = spec.Version,
            Changed = spec.Changed,
            CreatedAt = now,
            UpdatedAt = now,
        };
        await InScopeAsync(async db =>
        {
            db.SummaryTemplates.Add(template);
            db.SummaryTemplateSections.AddRange(spec.Sections.Select((section, position) => new SummaryTemplateSection
            {
                TemplateId = template.Id,
                Position = position,
                Heading = section.Heading,
                Instruction = section.Instruction,
            }));
            await db.SaveChangesAsync();
        });
        return template.Id;
    }

    // The six built-ins as the seeder writes them (unchanged, at their code version), by key. The host's own BuiltInSeeder has
    // normally written them already, so rows that exist are returned and only missing ones are written.
    public async Task<IReadOnlyDictionary<string, Guid>> BuiltInsAsync()
    {
        var ids = new Dictionary<string, Guid>();
        foreach (var builtIn in BuiltInTemplates.All)
        {
            var existing = await InScopeAsync(db => db.SummaryTemplates.AsNoTracking().Where(t => t.BuiltInKey == builtIn.Key).Select(t => (Guid?)t.Id).SingleOrDefaultAsync());
            ids[builtIn.Key] = existing ?? await TemplateAsync(new TemplateSpecRow(builtIn.Name)
            {
                BuiltInKey = builtIn.Key,
                BuiltInContentVersion = builtIn.ContentVersion,
                Version = builtIn.ContentVersion,
                InDetect = builtIn.InDetect,
                WhenToUse = builtIn.WhenToUse,
                Instructions = builtIn.Instructions,
                Sections = builtIn.Sections,
            });
        }
        return ids;
    }

    // Removes the built-in rows (and their sections), so a seeder run starts from an empty table.
    public Task RemoveBuiltInsAsync() => InScopeAsync(async db =>
    {
        var rows = await db.SummaryTemplates.Where(t => t.BuiltInKey != null).ToListAsync();
        var ids = rows.Select(r => r.Id).ToList();
        db.SummaryTemplateSections.RemoveRange(await db.SummaryTemplateSections.Where(s => ids.Contains(s.TemplateId)).ToListAsync());
        db.SummaryTemplates.RemoveRange(rows);
        await db.SaveChangesAsync();
    });

    // Changes one built-in row as an older server version or an admin would have left it.
    public Task EditBuiltInAsync(string key, Action<SummaryTemplate> edit) => InScopeAsync(async db =>
    {
        edit(await db.SummaryTemplates.SingleAsync(t => t.BuiltInKey == key));
        await db.SaveChangesAsync();
    });

    // Writes the summary row for a recording, with its versions and saved part notes.
    public Task SummaryAsync(Guid recordingId, SummarySpec spec) => InScopeAsync(async db =>
    {
        var now = clock.GetUtcNow();
        var current = spec.CurrentVersion ?? (spec.Versions.Count > 0 ? spec.Versions.Count : null);
        db.Summaries.Add(new Summary
        {
            RecordingId = recordingId,
            State = spec.State,
            Reason = spec.Reason,
            RequestedTemplateId = spec.RequestedTemplateId,
            QueuedAt = now,
            Position = spec.Position,
            StartedAt = spec.State is SummaryState.Detecting or SummaryState.Summarising or SummaryState.Combining ? now : null,
            UpdatedAt = now,
            CurrentVersionNumber = current,
            LatestVersionNumber = spec.Versions.Count,
            TemplateId = spec.TemplateId,
            TemplateName = spec.TemplateName,
            TemplateVersion = spec.TemplateVersion,
            Detected = spec.Detected,
            NotSure = spec.NotSure,
            DetectConfidence = spec.DetectConfidence,
            DetectTopTemplateId = spec.DetectTopTemplateId,
            DetectTopTemplateName = spec.DetectTopTemplateName,
            RequestedByUserId = spec.RequestedByUserId,
            RunnerUpTemplateId = spec.RunnerUpTemplateId,
            RunnerUpTemplateName = spec.RunnerUpTemplateName,
            RunnerUpConfidence = spec.RunnerUpConfidence,
            SampleFromMs = spec.SampleFromMs,
            SampleToMs = spec.SampleToMs,
            PartsDone = spec.PartsDone,
            PartsTotal = spec.PartsTotal,
            Error = spec.Error,
        });
        db.SummaryVersions.AddRange(spec.Versions.Select((version, i) => new SummaryVersion
        {
            RecordingId = recordingId,
            Number = i + 1,
            Markdown = version.Markdown,
            Kind = version.Kind,
            TemplateName = version.TemplateName,
            TemplateVersion = version.TemplateVersion,
            Detected = version.Detected,
            Model = version.Model,
            Host = version.Host,
            Parts = version.Parts,
            ByUserId = version.ByUserId,
            SuggestedTitle = version.SuggestedTitle,
            MadeAt = now.AddMinutes(i),
        }));
        db.SummaryParts.AddRange(spec.PartNotes.Select((notes, i) => new SummaryPart
        {
            RecordingId = recordingId,
            Index = i,
            FirstSegmentIndex = i * 10,
            LastSegmentIndex = (i * 10) + 9,
            Notes = notes,
            CreatedAt = now,
        }));
        await db.SaveChangesAsync();
    });

    private async Task InScopeAsync(Func<AppDbContext, Task> action)
    {
        using var scope = services.CreateScope();
        await action(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private async Task<T> InScopeAsync<T>(Func<AppDbContext, Task<T>> action)
    {
        using var scope = services.CreateScope();
        return await action(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }
}
