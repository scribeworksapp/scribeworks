using System.Net;
using ScribeWorks.WebApi.Tests.Ai.Providers;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Ai.Setup;

// What OpenRouter answers during quick setup: the key check, the model list and the Zero Data Retention list.
public static class QuickSetupStubs
{
    public const string KEY = "example-key-3f9a";

    // Priced per token, as OpenRouter writes them. "cheap/long" is the cheapest model with room, "tiny/ctx" is cheaper but too small.
    public const string CATALOGUE = """
{"data":[
  {"id":"google/gemini-3.1-flash-lite","name":"Flash Lite","context_length":1000000,"pricing":{"prompt":"0.0000001","completion":"0.0000004"}},
  {"id":"anthropic/claude-haiku-5.5","name":"Flash","context_length":1000000,"pricing":{"prompt":"0.0000003","completion":"0.0000025"}},
  {"id":"cheap/long","name":"Cheap Long","context_length":64000,"pricing":{"prompt":"0.00000001","completion":"0.00000002"}},
  {"id":"tiny/ctx","name":"Tiny Context","context_length":8000,"pricing":{"prompt":"0.000000001","completion":"0.000000001"}}
]}
""";

    // Only the second list's models have a host that keeps no text.
    public const string ZDR_ALL = """
{"data":[
  {"model_id":"google/gemini-3.1-flash-lite"},{"model_id":"anthropic/claude-haiku-5.5"},{"model_id":"cheap/long"},{"model_id":"tiny/ctx"}
]}
""";

    public const string ZDR_ONLY_CHEAP = """{"data":[{"model_id":"cheap/long"},{"model_id":"tiny/ctx"}]}""";

    public static void RespondOpenRouter(FakeLlmHandler llm, string catalogue = CATALOGUE, string zdr = ZDR_ALL)
        => llm.Respond = request => request.RequestUri!.AbsolutePath switch
        {
            ProviderStubs.KEY_PATH => FakeLlmHandler.Json(HttpStatusCode.OK, ProviderStubs.KEY_OK),
            "/api/v1/models" => FakeLlmHandler.Json(HttpStatusCode.OK, catalogue),
            "/api/v1/endpoints/zdr" => FakeLlmHandler.Json(HttpStatusCode.OK, zdr),
            _ => FakeLlmHandler.Json(HttpStatusCode.NotFound, "{}"),
        };
}
