namespace ScribeWorks.WebApi.Features.SummarySettings.Contracts;

// The part of the settings view only admins get. The model is not here: it is set in Settings › AI (D17).
public sealed record AdminSettingsView(AdminDefaultsView Defaults);
