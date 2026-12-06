using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// The stored text of current summary versions, for recordings the caller already proved are the person's own through
// IAgentRecordings (D28). It never filters by owner itself, so it must only be given ids that came from there.
public interface IAgentSummaries
{
    // The current version's markdown for each id that has one; ids with no current version are left out.
    Task<IReadOnlyDictionary<Guid, string>> CurrentMarkdownAsync(IReadOnlyCollection<Guid> recordingIds);
}

[RegisterPerRequest(For = typeof(IAgentSummaries))]
public sealed class AgentSummaries(AppDbContext db) : IAgentSummaries
{
    public async Task<IReadOnlyDictionary<Guid, string>> CurrentMarkdownAsync(IReadOnlyCollection<Guid> recordingIds)
        => await db.Summaries.AsNoTracking()
            .Where(s => recordingIds.Contains(s.RecordingId) && s.CurrentVersionNumber != null)
            .Join(
                db.SummaryVersions.AsNoTracking(),
                s => new { s.RecordingId, Number = s.CurrentVersionNumber!.Value },
                v => new { v.RecordingId, v.Number },
                (s, v) => new { v.RecordingId, v.Markdown })
            .ToDictionaryAsync(x => x.RecordingId, x => x.Markdown);
}
