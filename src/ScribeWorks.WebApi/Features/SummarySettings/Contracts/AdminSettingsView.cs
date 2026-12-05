namespace ScribeWorks.WebApi.Features.SummarySettings.Contracts;

// The part of the settings view only admins get.
public sealed record AdminSettingsView(EndpointView Endpoint, AdminDefaultsView Defaults);
