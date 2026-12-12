using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Features.Ai.Setup;

// D21: a short ordered list of OpenRouter models per task. Quick setup takes the first one the catalogue has that the privacy
// switch allows. Edit the lists here when better models arrive; nothing else reads them.
public static class RecommendedModels
{
    // A model with a smaller window than this is not picked when no recommended one is available.
    public const int MIN_CONTEXT_TOKENS = 32_000;

    private static readonly string[] CLEANUP =
    [
        "google/gemini-2.5-flash-lite",
        "openai/gpt-4.1-nano",
        "anthropic/claude-3.5-haiku",
    ];

    private static readonly string[] SUMMARY =
    [
        "google/gemini-2.5-flash",
        "openai/gpt-4.1-mini",
        "anthropic/claude-sonnet-4.5",
    ];

    public static IReadOnlyList<string> For(LlmTask task) => task == LlmTask.Summary ? SUMMARY : CLEANUP;
}
