namespace ScribeWorks.WebApi.Features.Agents.Tools;

public sealed record ListVocabularyResult(IReadOnlyList<ToolVocabularyWord> Words, int Total, string? NextCursor);
