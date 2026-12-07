namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// The summary as Markdown in the C3 format, how many parts it took, and the title the model proposed (null when it gave none).
public sealed record EngineResult(string Markdown, int Parts, string? SuggestedTitle = null);
