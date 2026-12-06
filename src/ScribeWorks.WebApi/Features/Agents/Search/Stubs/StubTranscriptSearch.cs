using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Agents.Search.Stubs;

// Finds nothing.
#pragma warning disable S1135
// TODO: replaced by the FTS5 search, which deletes this class and registers itself for ITranscriptSearch
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(ITranscriptSearch))]
public sealed class StubTranscriptSearch : ITranscriptSearch
{
    public Task<IReadOnlyList<SearchHit>> SearchAsync(Guid userId, string query, DateTimeOffset? from, DateTimeOffset? to, SourceKind? source, int limit)
        => Task.FromResult<IReadOnlyList<SearchHit>>([]);
}
