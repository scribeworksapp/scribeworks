namespace ScribeWorks.WebApi.Features.Vocabulary;

// A person's vocabulary with the server's folded in: what the clean-up engine, the pass and the phone's sync read. Stamp
// changes only when the content does.
public sealed record MergedVocabulary(IReadOnlyList<MergedTerm> Terms, string Stamp)
{
    public static MergedVocabulary Empty { get; } = new([], VocabularyResolver.StampOf([]));
}
