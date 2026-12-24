using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.CleanupSettings.Contracts;

// GET and PUT /api/settings/cleanup (C-S1). OpenIn is "clean" or "raw"; DefaultMode is a CleanupModeView id.
public sealed record CleanupSettingsView(
    bool AutoCleanUp,
    [param: PhoneValues("clean", "raw")] string OpenIn,
    [param: PhoneValues("verbatim", "light", "polished")] string DefaultMode,
    IReadOnlyList<CleanupModeView> Modes,
    string RawExample,
    CleanupModelView Model,
    string PrivacyNote);
