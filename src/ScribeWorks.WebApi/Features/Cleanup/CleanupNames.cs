using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;

namespace ScribeWorks.WebApi.Features.Cleanup;

/// <summary>The lower-camel ids the contracts use for the clean-up enums (JSON ids are lower-camel; the stored enums are not).</summary>
public static class CleanupNames
{
    public static string Id(CleanupMode mode) => mode switch
    {
        CleanupMode.Verbatim => "verbatim",
        CleanupMode.Light => "light",
        _ => "polished",
    };

    public static string Id(CleanupOpenIn openIn) => openIn == CleanupOpenIn.Raw ? "raw" : "clean";

    /// <summary>The mode an id names, or null for anything else (case-insensitive).</summary>
    public static CleanupMode? ParseMode(string? id) => id?.Trim().ToLowerInvariant() switch
    {
        "verbatim" => CleanupMode.Verbatim,
        "light" => CleanupMode.Light,
        "polished" => CleanupMode.Polished,
        _ => null,
    };
}
