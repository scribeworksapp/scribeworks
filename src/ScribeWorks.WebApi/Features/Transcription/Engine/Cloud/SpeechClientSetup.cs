namespace ScribeWorks.WebApi.Features.Transcription.Engine.Cloud;

// The named client every phrase sent to a cloud speech model goes through, so a test stubs that socket by name. It has no timeout
// of its own: CloudSpeechSession limits each request. It follows no redirect: that would send a person's audio on to a host they
// never agreed to.
public static class SpeechClientSetup
{
    public const string HTTP_CLIENT_NAME = "speech";

    public static IServiceCollection AddScribeWorksSpeech(this IServiceCollection services)
    {
        services.AddHttpClient(HTTP_CLIENT_NAME, client => client.Timeout = Timeout.InfiniteTimeSpan)
            .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false });
        return services;
    }
}
