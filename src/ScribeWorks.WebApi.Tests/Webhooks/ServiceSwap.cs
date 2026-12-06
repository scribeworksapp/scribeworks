using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace ScribeWorks.WebApi.Tests.Webhooks;

public static class ServiceSwap
{
    // Replaces whatever is registered for T with this instance, for a test host.
    public static IServiceCollection Swap<T>(this IServiceCollection services, T instance)
        where T : class
    {
        services.RemoveAll<T>();
        return services.AddSingleton(instance);
    }
}
