using System.Net;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Ai.Providers;

// What the sockets behind the named client "llm" say for the provider tests: an Ollama server and OpenRouter's key endpoint.
public static class ProviderStubs
{
    public const string KEY_PATH = "/api/v1/key";

    public const string KEY_OK = """{"data":{"label":"sk-or-v1-abc","limit":25,"limit_remaining":18.42,"limit_reset":"monthly","usage":6.58}}""";

    // models: name, size in bytes, context length (null for no model_info), capabilities (null for an Ollama that doesn't list them).
    public static void RespondOllama(FakeLlmHandler llm, params (string Name, long Size, int? Context, string[]? Capabilities)[] models)
    {
        llm.Respond = request =>
        {
            var path = request.RequestUri!.AbsolutePath;
            if (path == "/v1/models")
            {
                return FakeLlmHandler.Json(HttpStatusCode.OK, FakeLlmHandler.Models([.. models.Select(m => m.Name)]));
            }
            if (path == "/api/tags")
            {
                return FakeLlmHandler.Json(HttpStatusCode.OK, $$"""{"models":[{{string.Join(",", models.Select(m => $$"""{"name":"{{m.Name}}","size":{{m.Size}}}"""))}}]}""");
            }
            if (path == "/api/version")
            {
                return FakeLlmHandler.Json(HttpStatusCode.OK, """{"version":"0.9.2"}""");
            }
            if (path == "/api/show")
            {
                var body = new StreamReader(request.Content!.ReadAsStream()).ReadToEnd();
                var model = models.Single(m => body.Contains($"\"{m.Name}\""));
                var info = model.Context == null ? "{}" : $$"""{"llama.context_length":{{model.Context}}}""";
                var capabilities = model.Capabilities == null ? "" : $$""","capabilities":[{{string.Join(",", model.Capabilities.Select(c => $"\"{c}\""))}}]""";
                return FakeLlmHandler.Json(HttpStatusCode.OK, $$"""{"model_info":{{info}}{{capabilities}}}""");
            }
            return FakeLlmHandler.Json(HttpStatusCode.NotFound, "{}");
        };
    }

    // OpenRouter answers /key with this status and body, and anything else with an empty model list.
    public static void RespondKey(FakeLlmHandler llm, HttpStatusCode status, string body = KEY_OK)
        => llm.Respond = request => request.RequestUri!.AbsolutePath == KEY_PATH
            ? FakeLlmHandler.Json(status, body)
            : FakeLlmHandler.Json(HttpStatusCode.OK, FakeLlmHandler.Models());
}
