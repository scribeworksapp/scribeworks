namespace ScribeWorks.WebApi.Features.Findings.Views;

// GET and PUT /api/admin/findings (findings/admin.json). OffByEnvironment: Findings__Enabled turns it off and the switch can't
// turn it on.
public sealed record AdminFindingsView(bool Enabled, bool OffByEnvironment, string CollectorHost);
