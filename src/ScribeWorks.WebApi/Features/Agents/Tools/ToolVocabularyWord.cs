using ScribeWorks.WebApi.Features.Vocabulary.Contracts;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

public sealed record ToolVocabularyWord(Guid Id, string WriteAs, IReadOnlyList<string> HeardAs, string? Note)
{
    public static ToolVocabularyWord From(TermRowView row) => new(row.Id, row.WriteAs, row.HeardAs, row.Note);
}
