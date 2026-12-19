using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// The summary as Markdown in the C3 format, how many parts it took, the model that made it (the last to answer), whether any part came from the fallback, and the title the model proposed (null when it gave none), and the ids of the tags it chose (null when it made no choice, empty when it chose none).
public sealed record EngineResult(string Markdown, int Parts, RoutedModel MadeBy, bool ByFallback, string? SuggestedTitle = null, IReadOnlyList<Guid>? TagIds = null);
