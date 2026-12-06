using ScribeWorks.WebApi.Features.Cleanup.Data;

namespace ScribeWorks.WebApi.Features.Vocabulary;

// The result of adding a term: what happened, how many heard-as forms were new (all of them for a new term), and the term.
public sealed record WriteOutcome(WriteKind Kind, int NewForms, VocabularyTerm Term);
