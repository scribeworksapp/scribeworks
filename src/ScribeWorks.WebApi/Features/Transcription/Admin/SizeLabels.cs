using System.Globalization;

namespace ScribeWorks.WebApi.Features.Transcription.Admin;

// Gigabytes the way the page writes them (decimal, like the catalog's sizes).
public static class SizeLabels
{
    private const double GB = 1_000_000_000d;

    // Always one decimal: "1.0 GB".
    public static string Size(long bytes) => string.Create(CultureInfo.InvariantCulture, $"{bytes / GB:0.0} GB");

    // Whole numbers without the decimal: "4 GB", "2.5 GB".
    public static string Memory(long bytes)
    {
        var gb = Math.Round(bytes / GB, 1, MidpointRounding.AwayFromZero);
        return string.Create(CultureInfo.InvariantCulture, $"{gb:0.#} GB");
    }
}
