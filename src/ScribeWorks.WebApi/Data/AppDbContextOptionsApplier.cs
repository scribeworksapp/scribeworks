using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;

namespace ScribeWorks.WebApi.Data;

public static class AppDbContextOptionsApplier
{
    public static void ApplyAppDbContextConfigurations(IServiceProvider serviceProvider, DbContextOptionsBuilder optionsBuilder)
    {
        var appBuilder = new DbContextOptionsBuilder<AppDbContext>();
        foreach (var configuration in serviceProvider.GetServices<IDbContextOptionsConfiguration<AppDbContext>>())
        {
            configuration.Configure(serviceProvider, appBuilder);
        }

        var infrastructure = (IDbContextOptionsBuilderInfrastructure)optionsBuilder;
        foreach (var extension in appBuilder.Options.Extensions)
        {
            if (IsOtherDatabaseProviderExtension(extension))
            {
                continue;
            }

            infrastructure.AddOrUpdateExtension(extension);
        }
    }

    private static bool IsOtherDatabaseProviderExtension(object extension)
    {
        var typeName = extension.GetType().FullName ?? string.Empty;
        return typeName.Contains("Sqlite", StringComparison.Ordinal)
            || typeName.Contains("InMemory", StringComparison.Ordinal);
    }
}