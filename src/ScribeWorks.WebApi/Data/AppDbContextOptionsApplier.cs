using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;

namespace ScribeWorks.WebApi.Data;

public static class AppDbContextOptionsApplier
{
    public static void ApplyAppDbContextConfigurations(IServiceProvider serviceProvider, DbContextOptionsBuilder optionsBuilder)
    {
        foreach (var configuration in serviceProvider.GetServices<IDbContextOptionsConfiguration<AppDbContext>>())
        {
            configuration.Configure(serviceProvider, optionsBuilder);
        }
    }
}