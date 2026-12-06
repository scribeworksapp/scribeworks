using ScribeWorks.WebApi.Features.SummarySettings.Contracts;

namespace ScribeWorks.WebApi.Features.SummarySettings;

// The settings half of C4. Services throw BadRequestException (with the field) for a bad value.
public interface ISummarySettingsService
{
    // The caller's view: the admin part is null for a member.
    Task<SummarySettingsView> GetAsync();

    // Admin only (the controller's policy).
    Task<SummarySettingsView> UpdateAsync(UpdateSummarySettingsRequest request);

    Task<SummarySettingsView> UpdateMineAsync(MySummaryDefaultRequest request);

    // Admin only. Never throws for a bad endpoint: that is a result with ok false.
    Task<TestConnectionResult> TestAsync(TestConnectionRequest request);
}
