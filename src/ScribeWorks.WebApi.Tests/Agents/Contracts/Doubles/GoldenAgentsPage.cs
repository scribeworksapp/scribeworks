using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Agents.Settings.Views;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Agents.Contracts.Doubles;

// IAgentsPage answering with the goldens, so these tests pin the HTTP surface and stay green when the real page replaces the stub.
// Revoking UnknownId is the not-found case; any other id succeeds.
public sealed class GoldenAgentsPage : IAgentsPage
{
    public static readonly Guid UnknownId = Guid.Parse("00000000-0000-4000-8000-00000000dead");

    public Task<AgentsPageView> GetAsync() => Task.FromResult(GoldenJson.Read<AgentsPageView>("agents/agents-page.json"));

    public Task RevokeAsync(Guid id) => id == UnknownId ? throw new NotFoundException("not_found") : Task.CompletedTask;

    public Task<ActivityPageView> ActivityAsync(Guid? agent, string? before) => Task.FromResult(GoldenJson.Read<ActivityPageView>("agents/activity-page.json"));

    public Task<AgentsPageView> SetEnabledAsync(bool enabled) => GetAsync();
}
