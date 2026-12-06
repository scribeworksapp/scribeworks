namespace ScribeWorks.WebApi.Features.Summaries.Llm;

// The named client every call to the model goes through, so a test stubs that socket by name. It has no timeout of its own:
// OpenAiCompatibleClient limits each request to the admin's setting (default two minutes).
public static class LlmClientSetup
{
    public const string HTTP_CLIENT_NAME = "llm";

    public static IServiceCollection AddScribeWorksLlm(this IServiceCollection services)
    {
        services.AddHttpClient(HTTP_CLIENT_NAME, client => client.Timeout = Timeout.InfiniteTimeSpan);
        return services;
    }
}
