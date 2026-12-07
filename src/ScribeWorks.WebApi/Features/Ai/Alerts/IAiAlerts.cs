using ScribeWorks.WebApi.Features.Ai.Contracts;

namespace ScribeWorks.WebApi.Features.Ai.Alerts;

// The banners admins see when a provider needs attention (L3). Everyone else gets an empty list.
public interface IAiAlerts
{
    Task<IReadOnlyList<AiAlertView>> ListAsync();
}
