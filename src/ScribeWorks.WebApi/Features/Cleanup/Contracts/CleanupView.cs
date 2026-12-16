using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Cleanup.Contracts;

/// <summary>
/// C-CL1, C-CL2 and C-CL4: a recording's clean-up as the browser and phone show it. State is one of the <see cref="CleanupStates"/> values.
/// Mode is the mode of the stored clean text (null when there is none); DefaultMode and OpenIn are the caller's own settings. Segments is
/// filled only for ready and partial; every other state shows the raw text. Progress, Banner and Card are null when the state has none.
/// </summary>
public record CleanupView(
    [param: PhoneValues("none", "off", "notSetUp", "queued", "running", "waiting", "ready", "partial", "failed")] string State,
    [param: PhoneValues("verbatim", "light", "polished")] string? Mode,
    [param: PhoneValues("verbatim", "light", "polished")] string DefaultMode,
    [param: PhoneValues("clean", "raw")] string OpenIn,
    string PillLabel,
    CleanupProgressView? Progress,
    CleanupBannerView? Banner,
    CleanupCardView? Card,
    IReadOnlyList<FailedPartView> FailedParts,
    IReadOnlyList<CleanupModeView> Modes,
    IReadOnlyList<CleanSegmentView>? Segments);
