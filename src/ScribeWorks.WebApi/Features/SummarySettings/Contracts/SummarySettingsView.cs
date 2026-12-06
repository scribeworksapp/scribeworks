namespace ScribeWorks.WebApi.Features.SummarySettings.Contracts;

// GET /api/settings/summaries (C4, W12/W13/W16), and the reply to the two PUTs. admin is null for a member.
public sealed record SummarySettingsView(bool IsAdmin, YourDefaultView YourDefault, PrivacyView Privacy, AdminSettingsView? Admin);
