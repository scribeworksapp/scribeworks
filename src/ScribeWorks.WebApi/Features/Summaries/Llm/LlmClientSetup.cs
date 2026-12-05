namespace ScribeWorks.WebApi.Features.Summaries.Llm;

// The named client every call to the model goes through, so a test stubs that socket by name. Two minutes covers a slow
// local model on one part of a long transcript.
public static class LlmClientSetup
{
    public const string HTTP_CLIENT_NAME = "llm";

    public static IServiceCollection AddScribeWorksLlm(this IServiceCollection services)
    {
        services.AddHttpClient(HTTP_CLIENT_NAME, client => client.Timeout = TimeSpan.FromMinutes(2));
        return services;
    }
}
