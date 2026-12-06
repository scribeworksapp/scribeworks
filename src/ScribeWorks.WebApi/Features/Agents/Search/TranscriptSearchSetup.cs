using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Features.Agents.Search;

public static class TranscriptSearchSetup
{
    public static IServiceCollection AddTranscriptSearch(this IServiceCollection services)
    {
        services.RemoveAll<ITranscriptSearch>();
        services.AddScoped<ITranscriptSearch>(provider =>
        {
            var configuration = provider.GetRequiredService<IConfiguration>();
            var db = provider.GetRequiredService<AppDbContext>();
            var links = provider.GetRequiredService<RecordingLinks>();
            return DatabaseProviders.UsesPostgres(configuration)
                ? new PostgresTranscriptSearch(db, links)
                : new Fts5TranscriptSearch(db, links);
        });
        return services;
    }
}