namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// The summary as Markdown in the C3 format, and how many parts it took.
public sealed record EngineResult(string Markdown, int Parts);
