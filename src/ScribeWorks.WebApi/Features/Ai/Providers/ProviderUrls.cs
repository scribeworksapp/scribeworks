using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Ai.Providers;

// Where a provider's pieces live, from the address an admin typed: Ollama's own API sits at the server root, the OpenAI-style
// one under /v1. Either form of the address works.
public static class ProviderUrls
{
    public const string OPENROUTER_BASE = "https://openrouter.ai/api/v1";

    private const string V1 = "/v1";

    public static string? Clean(string? value)
        => LlmSettings.IsHttpUrl(value) ? value!.Trim().TrimEnd('/') : null;

    // The OpenAI-style base: the address with /v1 on the end.
    public static string OpenAiBase(string baseUrl) => baseUrl.EndsWith(V1, StringComparison.OrdinalIgnoreCase) ? baseUrl : baseUrl + V1;

    // The server root, where Ollama's /api lives.
    public static string Root(string baseUrl) => baseUrl.EndsWith(V1, StringComparison.OrdinalIgnoreCase) ? baseUrl[..^V1.Length] : baseUrl;
}
