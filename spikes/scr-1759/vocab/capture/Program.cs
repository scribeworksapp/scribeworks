// Runs the server's own CloudSpeechSession (and its phrase segmenter) on a float32 file and saves what it would send.
// Made vocab/app_request.json (capture) and the cut comparison (cut). Keep the build output outside the repository:
//   dotnet build -c Release Capture.csproj --artifacts-path <folder outside>   then, with the built Capture.dll:
//   dotnet Capture.dll capture <samples.f32> <out.json>     dotnet Capture.dll cut <samples.f32> <out.json>
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using ScribeWorks.WebApi.Features.Transcription.Cutting;
using ScribeWorks.WebApi.Features.Transcription.Engine.Cloud;

var floats = MemoryMarshal.Cast<byte, float>(File.ReadAllBytes(args[1])).ToArray();
if (args[0] == "cut")
{
    var phrases = new List<int[]>();
    var segmenter = new EnergyPhraseSegmenter(0, p => phrases.Add([p.StartMs, p.EndMs, p.Samples.Length]));
    for (var at = 0; at < floats.Length; at += 480_000) segmenter.Push(floats.AsSpan(at, Math.Min(480_000, floats.Length - at)));
    segmenter.Flush();
    File.WriteAllText(args[2], JsonSerializer.Serialize(phrases));
    return;
}
var seen = new List<object>();
var factory = new Factory(new Handler(seen));
foreach (var (language, openRouter) in new[] { ("th", true), ("en-GB", true), ("", false) })
{
    var endpoint = new CloudSpeechEndpoint("http://127.0.0.1:9/api/v1/audio/transcriptions", "127.0.0.1", "test-key", "vendor/model", "p", openRouter, openRouter);
    var session = new CloudSpeechSession(endpoint, factory, TimeProvider.System, NullLogger.Instance);
    await session.TranscribeAsync(floats, language.Length == 0 ? [] : [language], default);
}
File.WriteAllText(args[2], JsonSerializer.Serialize(seen));

sealed class Factory(HttpMessageHandler handler) : IHttpClientFactory
{
    public HttpClient CreateClient(string name) => new(handler, false);
}

sealed class Handler(List<object> seen) : HttpMessageHandler
{
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var body = await request.Content!.ReadAsByteArrayAsync(cancellationToken);
        seen.Add(new
        {
            method = request.Method.Method,
            authorization = request.Headers.Authorization?.ToString(),
            contentType = request.Content.Headers.ContentType!.ToString(),
            body = Convert.ToBase64String(body),
        });
        return new HttpResponseMessage(System.Net.HttpStatusCode.OK) { Content = new StringContent("{\"text\":\"x\"}") };
    }
}
