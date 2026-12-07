using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Data;

namespace ScribeWorks.WebApi.Features.Ai.Providers;

[RegisterSingleton(For = typeof(IProviderHealth))]
public sealed class ProviderHealth(IServiceScopeFactory scopes, TimeProvider clock) : IProviderHealth
{
    public async Task ReportAsync(Guid providerId, ProviderStatus status, CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var provider = await db.LlmProviders.SingleOrDefaultAsync(p => p.Id == providerId && p.DeletedAt == null, cancellationToken);
        if (provider == null)
        {
            return;
        }
        var now = clock.GetUtcNow();
        if (provider.Status != status)
        {
            provider.Status = status;
            provider.StatusSince = now;
        }
        provider.CheckedAt = now;
        await db.SaveChangesAsync(cancellationToken);
    }
}
