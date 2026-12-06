namespace ScribeWorks.WebApi.Features.Vocabulary.Contracts;

// Outcome is "new", "addsHeardAs", "skipped" or "problem". RowNumber counts the file's lines, the header being line 1.
public sealed record ImportRowView(int RowNumber, string WriteAs, IReadOnlyList<string> HeardAs, string Outcome, string OutcomeLabel, bool CommonWord);
