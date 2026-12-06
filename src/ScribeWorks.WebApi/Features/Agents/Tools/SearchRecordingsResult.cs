using ScribeWorks.WebApi.Features.Agents.Search;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// Hint is set only when nothing matched.
public sealed record SearchRecordingsResult(IReadOnlyList<SearchHit> Hits, string? Hint);
