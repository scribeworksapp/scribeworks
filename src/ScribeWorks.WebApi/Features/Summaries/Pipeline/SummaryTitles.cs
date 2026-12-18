using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Features.Summaries.Pipeline;

// Names a recording after its summary (SCR-1604), only while it still has its automatic name. TitleChangedAt stays null: no
// person renamed it, so a regenerate can still offer its new title as a suggestion.
public interface ISummaryTitles
{
    // True when the recording took the title.
    Task<bool> ApplyAsync(Guid recordingId, string? suggestedTitle, CancellationToken cancellationToken);
}

[RegisterPerRequest(For = typeof(ISummaryTitles))]
public sealed class SummaryTitles(AppDbContext db) : ISummaryTitles
{
    public async Task<bool> ApplyAsync(Guid recordingId, string? suggestedTitle, CancellationToken cancellationToken)
    {
        var suggestion = suggestedTitle?.Trim();
        if (string.IsNullOrEmpty(suggestion) || AutomaticTitle.Is(suggestion))
        {
            return false;
        }

        var current = await db.Recordings.AsNoTracking().Where(r => r.Id == recordingId).Select(r => r.Title).SingleOrDefaultAsync(cancellationToken);
        if (current == null || !AutomaticTitle.Is(current))
        {
            return false;
        }

        // One conditional update, so a rename or a Not now that lands at the same moment wins.
        var renamed = await db.Recordings
            .Where(r => r.Id == recordingId && r.Title == current && r.TitleChangedAt == null
                && !db.Summaries.Any(s => s.RecordingId == r.Id && s.TitleSuggestionDismissed))
            .ExecuteUpdateAsync(set => set.SetProperty(r => r.Title, suggestion), cancellationToken);
        return renamed > 0;
    }
}
