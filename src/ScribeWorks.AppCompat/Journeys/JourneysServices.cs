using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.AppCompat.Checks;

namespace ScribeWorks.AppCompat.Journeys;

public static class JourneysServices
{
    public static IServiceCollection AddJourneysCheck(this IServiceCollection services)
    {
        services.AddSingleton(_ => JourneySettings.FromEnvironment());
        services.AddSingleton<IRepositoryOrigin, GitRepositoryOrigin>();
        services.AddSingleton<IJourneyServers, JourneyServers>();
        services.AddSingleton<IJourneyRunner, NodeJourneyRunner>();
        services.AddSingleton<JourneyFiles>();
        services.AddSingleton<JourneyOutput>();
        return services.AddSingleton<ICheck, JourneysCheck>();
    }
}
