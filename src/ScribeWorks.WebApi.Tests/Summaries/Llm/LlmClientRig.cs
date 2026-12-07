using System.Net;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Summaries.Llm;

// The production client over a FakeLlmHandler standing in for the "llm" socket. LastBody is the JSON the client sent.
public sealed class LlmClientRig : IHttpClientFactory
{
    public const string OPENROUTER_URL = "https://openrouter.example/api/v1";

    public const string PLAIN_URL = "https://example.com/v1";

    private readonly FakeLlmHandler handler = new();

    public string? LastBody { get; private set; }

    public ILlmClient Client => new OpenAiCompatibleClient(this, new FakeTimeProvider(), NullLogger<OpenAiCompatibleClient>.Instance);

    public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);

    public void Answer(HttpStatusCode status, string body)
        => handler.RespondAsync = async (request, token) =>
        {
            LastBody = request.Content == null ? null : await request.Content.ReadAsStringAsync(token);
            return FakeLlmHandler.Json(status, body);
        };

    public static IReadOnlyList<LlmMessage> Hello { get; } = [new LlmMessage(LlmRole.User, "Hi")];
}
