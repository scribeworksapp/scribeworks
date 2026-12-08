using Agoda.IoC.Core;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Ai.Providers;

// The key is unsealed with the purpose SCR-3 sealed it with, so the upgrade can copy the sealed key unchanged. Nothing is
// cached: an admin's change applies to the next call.
[RegisterSingleton(For = typeof(IProviderStore))]
public sealed class ProviderStore(IServiceScopeFactory scopes, IConfiguration configuration, IDataProtectionProvider protection, TimeProvider clock) : IProviderStore
{
    private readonly IDataProtector _protector = protection.CreateProtector(LlmSettings.KEY_PURPOSE);

    public async Task<IReadOnlyList<ProviderRecord>> ListAsync(CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var rows = await db.LlmProviders.AsNoTracking().Where(p => p.DeletedAt == null).ToListAsync(cancellationToken);
        var records = rows.Select(Of).OrderBy(p => p.Name, StringComparer.OrdinalIgnoreCase).ThenBy(p => p.Id).ToList();
        if (Environment() is { } fromEnvironment)
        {
            records.Insert(0, fromEnvironment);
        }
        return records;
    }

    public async Task<ProviderRecord?> GetAsync(Guid id, CancellationToken cancellationToken)
    {
        if (id == LlmProviders.ENVIRONMENT_ID)
        {
            return Environment();
        }
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = await db.LlmProviders.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id && p.DeletedAt == null, cancellationToken);
        return row == null ? null : Of(row);
    }

    private ProviderRecord Of(LlmProvider row) => new(
        row.Id, row.Name, row.Kind, row.Where, row.BaseUrl,
        string.IsNullOrEmpty(row.ProtectedApiKey) ? null : _protector.Unprotect(row.ProtectedApiKey),
        row.KeyLast4, row.Status, row.StatusSince, row.CreditLabel, row.LimitLabel, row.ServerLabel, row.CheckedAt, false);

    // D14: the variables as a locked Custom provider. Where it runs can't be known, so it is Cloud, as D15 does.
    private ProviderRecord? Environment()
    {
        var baseUrl = LlmEnvironment.Text(configuration, LlmSetup.BASE_URL_KEY);
        if (!LlmSettings.IsHttpUrl(baseUrl))
        {
            return null;
        }
        var apiKey = LlmEnvironment.Text(configuration, LlmSetup.API_KEY_KEY);
        return new ProviderRecord(
            LlmProviders.ENVIRONMENT_ID, LlmProviders.ENVIRONMENT_NAME, ProviderKind.Custom, ModelWhere.Cloud, baseUrl!.Trim().TrimEnd('/'),
            apiKey, apiKey is { Length: >= 4 } ? apiKey[^4..] : null, ProviderStatus.Working, clock.GetUtcNow(), null, null, null, null, true);
    }
}
