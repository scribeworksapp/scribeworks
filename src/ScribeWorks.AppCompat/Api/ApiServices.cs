using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.AppCompat.Checks;

namespace ScribeWorks.AppCompat.Api;

public static class ApiServices
{
    public static IServiceCollection AddApiCheck(this IServiceCollection services)
        => services.AddSingleton<ICheck, ApiCheck>();
}
