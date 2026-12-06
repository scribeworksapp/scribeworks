using ScribeWorks.WebApi.Features.Cleanup.Contracts;

namespace ScribeWorks.WebApi.Features.Cleanup;

/// <summary>Reads clean-up state as the browser and phone show it. The recording must already have been checked for access.</summary>
public interface ICleanupViews
{
    /// <summary>C-CL1 for one recording, with the caller's own default mode and open-in setting.</summary>
    Task<CleanupView> ViewAsync(Guid recordingId);

    /// <summary>C-CL3, or null when the recording has no clean text (state is not ready or partial).</summary>
    Task<ChangesView?> ChangesAsync(Guid recordingId);

    /// <summary>The clean text by raw segment index, or null when the recording has no clean text. A raw segment missing from it keeps its raw text.</summary>
    Task<IReadOnlyDictionary<int, string>?> CleanTextAsync(Guid recordingId);
}
