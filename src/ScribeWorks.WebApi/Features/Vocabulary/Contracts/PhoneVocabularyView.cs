namespace ScribeWorks.WebApi.Features.Vocabulary.Contracts;

// GET /api/vocabulary/phone (C-V7). Stamp changes whenever the merged list does. Hotwords: at most 500.
public sealed record PhoneVocabularyView(string Stamp, IReadOnlyList<string> Hotwords, PhoneCountsView Counts, IReadOnlyList<PhoneTermView> Rows);
