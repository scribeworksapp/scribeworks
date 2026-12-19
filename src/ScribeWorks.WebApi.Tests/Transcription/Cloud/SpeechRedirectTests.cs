using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using ScribeWorks.WebApi.Features.Transcription;
using ScribeWorks.WebApi.Features.Transcription.Engine.Cloud;

namespace ScribeWorks.WebApi.Tests.Transcription.Cloud;

// The real "speech" client against a server on this machine: the other tests stub its socket, and it is the socket that would
// follow a redirect.
[TestFixture]
public class SpeechRedirectTests
{
    [Test]
    public async Task ProviderThatRedirects_ShouldFailWithoutTheAudioGoingOn()
    {
        var sentOn = 0;
        var builder = WebApplication.CreateSlimBuilder();
        builder.Services.AddScribeWorksSpeech();
        await using var server = builder.Build();
        server.Urls.Add("http://127.0.0.1:0");
        server.MapPost("/v1/audio/transcriptions", () => Results.Redirect("/elsewhere", permanent: false, preserveMethod: true));
        server.MapPost("/elsewhere", () =>
        {
            Interlocked.Increment(ref sentOn);
            return Results.Json(new { text = "heard elsewhere" });
        });
        await server.StartAsync();
        var endpoint = new CloudSpeechEndpoint($"{server.Urls.Single()}/v1/audio/transcriptions", "127.0.0.1", "key", "whisper-1", "Example AI", false, false);
        await using var session = new CloudSpeechSession(endpoint, server.Services.GetRequiredService<IHttpClientFactory>(), TimeProvider.System, NullLogger.Instance);

        var failure = await Should.ThrowAsync<TranscriptionFailedException>(session.TranscribeAsync(new float[1600], ["en"], CancellationToken.None));

        failure.Retryable.ShouldBeFalse();
        sentOn.ShouldBe(0);
    }
}
