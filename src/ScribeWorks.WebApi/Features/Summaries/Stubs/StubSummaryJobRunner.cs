#pragma warning disable S1135 // The TODO below is the marker for the task that replaces this stub.
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Summaries.Stubs;

// TODO: replace with the runner that reads the settings, runs Detect when needed, drives the engine with progress and saved
// parts, and records failures in plain words. This one marks the job's summary Ready with the stub engine's text as a new
// version, whatever the settings say.
[RegisterPerRequest(For = typeof(ISummaryJobRunner))]
public sealed class StubSummaryJobRunner(AppDbContext db, ITemplateCatalog templates, ISummaryEngine engine, TimeProvider clock) : ISummaryJobRunner
{
    private static readonly LlmEndpoint _stubEndpoint = new("http://localhost:11434/v1", null, "stub", LlmSetup.DEFAULT_CONTEXT_TOKENS);

    public async Task RunAsync(Guid recordingId, CancellationToken cancellationToken)
    {
        var summary = await db.Summaries.SingleOrDefaultAsync(s => s.RecordingId == recordingId, cancellationToken);
        if (summary == null)
        {
            return;
        }
        var title = await db.Recordings.Where(r => r.Id == recordingId).Select(r => r.Title).SingleAsync(cancellationToken);
        var template = await templates.GetGeneralAsync(cancellationToken);
        var result = await engine.SummariseAsync(
            template,
            new TranscriptInput(title, null, 0, []),
            _stubEndpoint,
            [],
            new Progress<PartProgress>(),
            cancellationToken);
        var now = clock.GetUtcNow();
        summary.LatestVersionNumber++;
        db.SummaryVersions.Add(new SummaryVersion
        {
            RecordingId = recordingId,
            Number = summary.LatestVersionNumber,
            Markdown = result.Markdown,
            Kind = SummaryVersionKind.Generated,
            TemplateId = template.Id,
            TemplateName = template.Name,
            TemplateVersion = template.Version,
            Model = _stubEndpoint.Model,
            Host = _stubEndpoint.Host,
            Parts = result.Parts,
            MadeAt = now,
        });
        summary.CurrentVersionNumber = summary.LatestVersionNumber;
        summary.State = SummaryState.Ready;
        summary.Position = null;
        summary.Error = null;
        summary.UpdatedAt = now;
        await db.SaveChangesAsync(cancellationToken);
    }
}
