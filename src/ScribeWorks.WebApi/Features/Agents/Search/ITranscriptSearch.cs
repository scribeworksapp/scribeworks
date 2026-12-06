using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Agents.Search;

// Search over a person's own recordings: titles first, then transcript lines by rank (D9). Never anyone else's, and never
// deleted ones (D4, D28).
public interface ITranscriptSearch
{
    Task<IReadOnlyList<SearchHit>> SearchAsync(Guid userId, string query, DateTimeOffset? from, DateTimeOffset? to, SourceKind? source, int limit);
}
