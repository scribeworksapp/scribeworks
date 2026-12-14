using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.AppCompat.Checks;

namespace ScribeWorks.AppCompat.Journeys;

public static class JourneysServices
{
    public static IServiceCollection AddJourneysCheck(this IServiceCollection services)
        => services.AddSingleton<ICheck, JourneysCheck>();
}
