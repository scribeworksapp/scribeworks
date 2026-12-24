using System.Globalization;

namespace ScribeWorks.WebApi.Features.Transcription.Admin;

// Gigabytes the way the page writes them (decimal, like the catalog's sizes).
public static class SizeLabels
{
    private const double GB = 1_000_000_000d;

    // Always one decimal: "1.0 GB".
    public static string Size(long bytes) => string.Create(CultureInfo.InvariantCulture, $"{bytes / GB:0.0} GB");

    // Whole numbers without the decimal: "4 GB", "2.5 GB".
    public static string Memory(long bytes) => Whole(Math.Round(bytes / GB, 1, MidpointRounding.AwayFromZero));

    // What a server has, rounded down: 3.96 GB is too little for a model that needs 4 GB, so it must not read "4 GB".
    public static string Limit(long bytes) => Whole(Math.Floor(bytes / (GB / 10)) / 10);

    private static string Whole(double gb) => string.Create(CultureInfo.InvariantCulture, $"{gb:0.#} GB");
}
