namespace ScribeWorks.WebApi.Features.Summaries.Llm;

// The SCRIBEWORKS_LLM_* variables, read through IConfiguration each time they are asked for (never cached), so a test sets them
// with extra config and a change shows on the next call. A variable that is set and not blank wins over the database and locks
// its field (D12).
public static class LlmEnvironment
{
    public static string? Text(IConfiguration configuration, string key)
        => string.IsNullOrWhiteSpace(configuration[key]) ? null : configuration[key]!.Trim();

    // Null when the variable is not set or is not a whole number of at least 1, so a typo can't lock the field to nothing.
    public static int? ContextTokens(IConfiguration configuration)
        => int.TryParse(Text(configuration, LlmSetup.CONTEXT_TOKENS_KEY), out var tokens) && tokens >= 1 ? tokens : null;

    // Null when the variable is not set or is not a whole number of seconds from 10 to 3600, so a typo can't lock the field.
    public static int? RequestTimeoutSeconds(IConfiguration configuration)
        => int.TryParse(Text(configuration, LlmSetup.REQUEST_TIMEOUT_SECONDS_KEY), out var seconds)
            && seconds is >= LlmSetup.MIN_REQUEST_TIMEOUT_SECONDS and <= LlmSetup.MAX_REQUEST_TIMEOUT_SECONDS
                ? seconds
                : null;
}
