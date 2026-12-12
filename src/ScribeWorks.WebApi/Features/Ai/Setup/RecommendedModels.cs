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
        "google/gemini-3.1-flash-lite",
        "anthropic/claude-haiku-5.5",
        "openai/gpt-6-luna",
    ];

    private static readonly string[] SUMMARY =
    [
        "anthropic/claude-haiku-5.5",
        "google/gemini-3.7-flash",
        "openai/gpt-6-luna",
    ];

    public static IReadOnlyList<string> For(LlmTask task) => task == LlmTask.Summary ? SUMMARY : CLEANUP;
}
