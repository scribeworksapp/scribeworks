using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Features.Summaries.Pipeline;

// On start: recordings summarised before SCR-1604 take the title their current summary already has. It finds nothing on later
// starts, unless the server stopped between writing a summary and naming its recording.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class SummaryTitlesStartup(IServiceScopeFactory scopes, ILogger<SummaryTitlesStartup> logger) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var titles = scope.ServiceProvider.GetRequiredService<ISummaryTitles>();
        var candidates = await (
            from recording in db.Recordings.AsNoTracking()
            join summary in db.Summaries on recording.Id equals summary.RecordingId
            join version in db.SummaryVersions on summary.RecordingId equals version.RecordingId
            where version.Number == summary.CurrentVersionNumber
                && version.SuggestedTitle != null
                && recording.TitleChangedAt == null
                && !summary.TitleSuggestionDismissed
                && recording.Title.Contains(" · ")
            select new { recording.Id, recording.Title, version.SuggestedTitle }).ToListAsync(cancellationToken);

        var renamed = 0;
        foreach (var candidate in candidates.Where(c => AutomaticTitle.Is(c.Title)))
        {
            if (await titles.ApplyAsync(candidate.Id, candidate.SuggestedTitle, cancellationToken))
            {
                renamed++;
            }
        }

        if (renamed > 0)
        {
            logger.LogInformation("Named {Count} recordings after their summaries", renamed);
        }
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
