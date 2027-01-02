using ScribeWorks.WebApi.Features.Findings.Views;

namespace ScribeWorks.WebApi.Features.Findings;

// What the web app needs to count what the caller uses, and the admin's Settings › Feature counts.
public interface IFindingsPage
{
    Task<FindingsView> GetAsync();

    Task<AdminFindingsView> GetAdminAsync();

    Task<AdminFindingsView> SetEnabledAsync(bool enabled);

    // One admin's answer is enough: the notice is gone for all of them.
    Task NoticeSeenAsync();
}
