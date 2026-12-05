using System.Text;

namespace ScribeWorks.WebApi.Features.Summaries.Llm;

// The one OpenAI-compatible endpoint, resolved (environment over database). ApiKey is null for Ollama and llama.cpp.
// ContextTokens is the model's window, which sets how a long transcript is split. ToString names the host and model only,
// so a stray log line can't print the key.
public sealed record LlmEndpoint(string BaseUrl, string? ApiKey, string Model, int ContextTokens)
{
    public string Host => new Uri(BaseUrl).Host;

    private bool PrintMembers(StringBuilder builder)
    {
        builder.Append("Host = ").Append(Host).Append(", Model = ").Append(Model);
        return true;
    }
}
