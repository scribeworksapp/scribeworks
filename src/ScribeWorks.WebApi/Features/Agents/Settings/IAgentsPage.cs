using ScribeWorks.WebApi.Features.Agents.Settings.Views;

namespace ScribeWorks.WebApi.Features.Agents.Settings;

// What Settings › Agents reads and does for the caller (C3). Revoking an unknown id, or another person's, throws NotFoundException("not_found").
public interface IAgentsPage
{
    Task<AgentsPageView> GetAsync();

    Task RevokeAsync(Guid id);

    Task<ActivityPageView> ActivityAsync(Guid? agent, string? before);

    // Admins only (the controller's policy). Returns the page as GET /api/agents would.
    Task<AgentsPageView> SetEnabledAsync(bool enabled);
}
