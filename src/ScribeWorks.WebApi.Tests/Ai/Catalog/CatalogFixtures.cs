using System.Net;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Ai.Catalog;

// Small recordings of what the three providers answer, trimmed to the fields the catalogue reads. No live calls.
public static class CatalogFixtures
{
    public const string LOCAL_URL = "http://localhost:11434/v1";

    public const string OPENROUTER_URL = "https://openrouter.ai/api/v1";

    public const string LOCAL_MODELS = """{"object":"list","data":[{"id":"qwen3:14b","object":"model"},{"id":"qwen3:8b","object":"model"}]}""";

    public const string OLLAMA_TAGS = """{"models":[{"name":"qwen3:14b","size":9276198565},{"name":"qwen3:8b","size":5225388164}]}""";

    public const string OLLAMA_SHOW_14B = """{"model_info":{"general.architecture":"qwen3","qwen3.context_length":40960}}""";

    public const string OLLAMA_SHOW_8B = """{"model_info":{"general.architecture":"qwen3","qwen3.context_length":8192}}""";

    // Prices are strings of USD per token, as OpenRouter writes them. "-1" is a router with no fixed price.
    public const string OPENROUTER_MODELS = """
{"data":[
  {"id":"mistralai/mistral-small-3.2","name":"Mistral Small 3.2","context_length":128000,"pricing":{"prompt":"0.000000075","completion":"0.0000002"}},
  {"id":"anthropic/claude-haiku-5.5","name":"Claude Haiku 5.5","context_length":200000,"pricing":{"prompt":"0.000001","completion":"0.000005"}},
  {"id":"vendor/keeps-text","name":"Keeps Text","context_length":32768,"pricing":{"prompt":"0.0000005","completion":"0.000001"}},
  {"id":"openrouter/auto","name":"Auto Router","context_length":2000000,"pricing":{"prompt":"-1","completion":"-1"}}
]}
""";

    public const string OPENROUTER_ZDR = """
{"data":[
  {"model_id":"mistralai/mistral-small-3.2","name":"Chutes | mistralai/mistral-small-3.2","provider_name":"Chutes"},
  {"model_id":"anthropic/claude-haiku-5.5","name":"Anthropic | anthropic/claude-haiku-5.5","provider_name":"Anthropic"},
  {"model_id":"openrouter/auto","name":"Router","provider_name":"OpenRouter"}
]}
""";

    public static void AsOpenRouter(LlmProvider provider)
    {
        provider.Name = "OpenRouter";
        provider.Kind = ProviderKind.OpenRouter;
        provider.Where = ModelWhere.Cloud;
        provider.BaseUrl = OPENROUTER_URL;
    }

    public static void AsCloudCustom(LlmProvider provider)
    {
        provider.Kind = ProviderKind.Custom;
        provider.Where = ModelWhere.Cloud;
    }

    // Answers the way a healthy local Ollama and OpenRouter do, by path. localModels is what the local server lists.
    public static void RespondHealthy(FakeLlmHandler llm, string localModels = LOCAL_MODELS) => llm.RespondAsync = async (request, ct) =>
    {
        var path = request.RequestUri!.AbsolutePath;
        var body = path switch
        {
            "/v1/models" => localModels,
            "/api/tags" => OLLAMA_TAGS,
            "/api/version" => """{"version":"0.9.2"}""",
            "/api/show" => (await request.Content!.ReadAsStringAsync(ct)).Contains("qwen3:14b") ? OLLAMA_SHOW_14B : OLLAMA_SHOW_8B,
            "/api/v1/models" => OPENROUTER_MODELS,
            "/api/v1/endpoints/zdr" => OPENROUTER_ZDR,
            _ => null,
        };
        return body == null ? FakeLlmHandler.Json(HttpStatusCode.NotFound, "{}") : FakeLlmHandler.Json(HttpStatusCode.OK, body);
    };
}
