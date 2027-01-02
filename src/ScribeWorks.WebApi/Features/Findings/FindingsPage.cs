using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Findings.Views;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Findings;

[RegisterPerRequest(For = typeof(IFindingsPage))]
public sealed class FindingsPage(
    AppDbContext db,
    IFindingsSwitch findings,
    FindingsSettings settings,
    IUserAccounts accounts,
    ICurrentUser currentUser) : IFindingsPage
{
    public async Task<FindingsView> GetAsync()
    {
        if (!await findings.IsOnAsync())
        {
            return new FindingsView(null, false);
        }
        var me = currentUser.Id ?? throw new InvalidOperationException("signed_out");
        var isAdmin = (await accounts.FindAsync(me))?.IsAdmin ?? false;
        return new FindingsView(
            new FindingsStart(FindingsSettings.APP, me, settings.Collector),
            isAdmin && !await db.ServerSettings.AsNoTracking().Where(s => s.Id == ServerSettings.ROW_ID).Select(s => s.FindingsNoticeSeen).SingleAsync());
    }

    public async Task<AdminFindingsView> GetAdminAsync() => new(
        await findings.IsOnAsync(),
        settings.OffByEnvironment,
        Uri.TryCreate(settings.Collector, UriKind.Absolute, out var collector) ? collector.Authority : settings.Collector);

    public async Task<AdminFindingsView> SetEnabledAsync(bool enabled)
    {
        await findings.SetAsync(enabled);
        return await GetAdminAsync();
    }

    public async Task NoticeSeenAsync()
        => await db.ServerSettings.Where(s => s.Id == ServerSettings.ROW_ID).ExecuteUpdateAsync(set => set.SetProperty(s => s.FindingsNoticeSeen, true));
}
