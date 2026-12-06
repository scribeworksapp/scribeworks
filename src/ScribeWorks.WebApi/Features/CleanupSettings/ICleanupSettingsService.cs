using ScribeWorks.WebApi.Features.CleanupSettings.Contracts;

namespace ScribeWorks.WebApi.Features.CleanupSettings;

// C-S1. The request reaches UpdateAsync already checked by CleanupSettingsGuards.
public interface ICleanupSettingsService
{
    Task<CleanupSettingsView> GetAsync();

    Task<CleanupSettingsView> UpdateAsync(UpdateCleanupSettingsRequest request);
}
