using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;

namespace ScribeWorks.WebApi.Features.Findings;

// The admin's switch for Findings on the whole server. On by default.
public interface IFindingsSwitch
{
    // Whether features are counted: the switch is on and the environment doesn't turn it off. Reading it also brings this
    // instance's package in line, so a change made on another instance, or before a restart, holds here too.
    Task<bool> IsOnAsync();

    Task SetAsync(bool on);
}

[RegisterPerRequest(For = typeof(IFindingsSwitch))]
public sealed class FindingsSwitch(AppDbContext db, FindingsSwitchProvider package, FindingsSettings settings) : IFindingsSwitch
{
    public async Task<bool> IsOnAsync()
    {
        var on = await db.ServerSettings.AsNoTracking().Where(s => s.Id == ServerSettings.ROW_ID).Select(s => s.FindingsEnabled).SingleAsync();
        package.Apply(on);
        return on && !settings.OffByEnvironment;
    }

    // An admin who uses the switch knows about it, so the notice goes too.
    public async Task SetAsync(bool on)
    {
        await db.ServerSettings.Where(s => s.Id == ServerSettings.ROW_ID)
            .ExecuteUpdateAsync(set => set.SetProperty(s => s.FindingsEnabled, on).SetProperty(s => s.FindingsNoticeSeen, true));
        package.Apply(on);
    }
}
