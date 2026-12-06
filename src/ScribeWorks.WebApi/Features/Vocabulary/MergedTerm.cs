namespace ScribeWorks.WebApi.Features.Vocabulary;

// One term of a person's merged list. List is "mine" or "server". HeardAs is lower-case and may be empty (a spelling-only
// term). OverridesServer is set on a term of theirs that took over a server term's spelling or forms.
public sealed record MergedTerm(Guid TermId, string WriteAs, IReadOnlyList<string> HeardAs, string List, bool OverridesServer, string? Note);
