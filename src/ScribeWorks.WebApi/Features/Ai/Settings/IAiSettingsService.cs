using ScribeWorks.WebApi.Features.Ai.Contracts;

namespace ScribeWorks.WebApi.Features.Ai.Settings;

// Settings > AI (L3): the page, a task's model and the server-wide privacy switch. A member and a device session get the read-only view.
public interface IAiSettingsService
{
    Task<AiSettingsView> GetAsync();

    Task<AiSettingsView> SetTaskAsync(string task, TaskModelRequest request);

    Task<AiSettingsView> SetPrivacyAsync(PrivacyRequest request);
}
