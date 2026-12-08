namespace ScribeWorks.WebApi.Features.Ai.Routing;

// Where a task's calls go: its model and the optional fallback.
public sealed record TaskRoute(LlmTask Task, RoutedModel Primary, RoutedModel? Fallback)
{
    // A long transcript is split to fit the smaller window of the two, so either can take any part.
    public int SmallestContextTokens => Fallback == null
        ? Primary.Endpoint.ContextTokens
        : Math.Min(Primary.Endpoint.ContextTokens, Fallback.Endpoint.ContextTokens);
}
