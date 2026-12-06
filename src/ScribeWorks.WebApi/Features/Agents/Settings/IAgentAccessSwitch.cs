using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Features.Agents.Settings;

// The admin switch for agent access on the whole server (D6). Off refuses every call and keeps the connections.
public interface IAgentAccessSwitch
{
    Task<bool> IsOnAsync();

    Task SetAsync(bool on);
}

[RegisterPerRequest(For = typeof(IAgentAccessSwitch))]
public sealed class AgentAccessSwitch(AppDbContext db) : IAgentAccessSwitch
{
    public Task<bool> IsOnAsync()
        => db.ServerSettings.AsNoTracking().Where(s => s.Id == ServerSettings.ROW_ID).Select(s => s.AgentsEnabled).SingleAsync();

    public async Task SetAsync(bool on)
        => await db.ServerSettings.Where(s => s.Id == ServerSettings.ROW_ID).ExecuteUpdateAsync(set => set.SetProperty(s => s.AgentsEnabled, on));
}
