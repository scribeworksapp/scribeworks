using System.Net;
using System.Text;

namespace ScribeWorks.WebApi.Tests.Summaries.Settings;

// Stands in for the socket behind the named client "llm": the production client runs as it is, only the answer is canned.
// Respond is set per test; Requests records what was asked (method, path and the Authorization header).
public sealed class FakeLlmHandler : HttpMessageHandler
{
    public const string CHAT_OK = """{"choices":[{"message":{"role":"assistant","content":"ok"}}]}""";

    public Func<HttpRequestMessage, HttpResponseMessage> Respond { get; set; } = _ => Json(HttpStatusCode.OK, "{}");

    private readonly List<string> _requests = [];

    public IReadOnlyList<string> Requests => _requests;

    public void ClearRequests() => _requests.Clear();

    public static HttpResponseMessage Json(HttpStatusCode status, string body)
        => new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };

    public static string Models(params string[] ids)
        => $$"""{"data":[{{string.Join(",", ids.Select(id => $$"""{"id":"{{id}}"}"""))}}]}""";

    // A healthy endpoint that lists these models and answers a chat.
    public void RespondOk(params string[] models) => Respond = request => request.Method == HttpMethod.Get
        ? Json(HttpStatusCode.OK, Models(models))
        : Json(HttpStatusCode.OK, CHAT_OK);

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        _requests.Add($"{request.Method} {request.RequestUri!.AbsolutePath} {request.Headers.Authorization}");
        return Task.FromResult(Respond(request));
    }
}
