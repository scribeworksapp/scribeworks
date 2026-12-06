using ScribeWorks.WebApi.Features.Summaries.Data;

namespace ScribeWorks.WebApi.Features.Summaries.Llm;

// What ILlmSettings resolves: the endpoint (null when none is set up), the auto switch and the default for people who haven't
// chosen. The constants are the environment variables that win over the database and lock their fields (D12); they are read
// through IConfiguration.
public sealed record LlmSetup(LlmEndpoint? Endpoint, bool AutoSummarise, SummaryMode DefaultMode, Guid? DefaultTemplateId)
{
    public const string BASE_URL_KEY = "SCRIBEWORKS_LLM_BASE_URL";

    public const string API_KEY_KEY = "SCRIBEWORKS_LLM_API_KEY";

    public const string MODEL_KEY = "SCRIBEWORKS_LLM_MODEL";

    public const string CONTEXT_TOKENS_KEY = "SCRIBEWORKS_LLM_CONTEXT_TOKENS";

    public const int DEFAULT_CONTEXT_TOKENS = 8192;

    public const string REQUEST_TIMEOUT_SECONDS_KEY = "SCRIBEWORKS_LLM_TIMEOUT_SECONDS";

    public const int DEFAULT_REQUEST_TIMEOUT_SECONDS = 120;

    public const int MIN_REQUEST_TIMEOUT_SECONDS = 10;

    public const int MAX_REQUEST_TIMEOUT_SECONDS = 3600;
}
