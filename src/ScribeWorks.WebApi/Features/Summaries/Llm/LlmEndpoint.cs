using System.Text;

namespace ScribeWorks.WebApi.Features.Summaries.Llm;

// The one OpenAI-compatible endpoint, resolved (environment over database). ApiKey is null for Ollama and llama.cpp.
// ContextTokens is the model's window, which sets how a long transcript is split. RequestTimeoutSeconds is how long one request
// may take before it counts as unanswered. ToString names the host and model only,
// so a stray log line can't print the key.
public sealed record LlmEndpoint(string BaseUrl, string? ApiKey, string Model, int ContextTokens, int RequestTimeoutSeconds = LlmSetup.DEFAULT_REQUEST_TIMEOUT_SECONDS,
    Guid? ProviderId = null, bool IsOpenRouter = false, bool DenyDataCollection = false)
{
    public string Host => new Uri(BaseUrl).Host;

    private bool PrintMembers(StringBuilder builder)
    {
        builder.Append("Host = ").Append(Host).Append(", Model = ").Append(Model);
        return true;
    }
}
