using System.Globalization;

namespace ScribeWorks.WebApi.Features.Ai.Labels;

/// <summary>Token counts and context sizes as the browser and phone show them.</summary>
public static class TokenLabels
{
    /// <summary>"14,210 in · 812 out".</summary>
    public static string InOut(long input, long output) =>
        $"{input.ToString("N0", CultureInfo.InvariantCulture)} in · {output.ToString("N0", CultureInfo.InvariantCulture)} out";

    /// <summary>A total: "14,210" below a million, "4.62M" from a million up.</summary>
    public static string Count(long tokens) =>
        tokens >= 1_000_000
            ? (tokens / 1_000_000m).ToString("0.00", CultureInfo.InvariantCulture) + "M"
            : tokens.ToString("N0", CultureInfo.InvariantCulture);

    /// <summary>A context length: "8k", "41k", "131k", "1M". Not a model's exact limit, a label to compare by.</summary>
    public static string Context(int tokens)
    {
        if (tokens >= 1_000_000)
        {
            return (tokens / 1_000_000m).ToString("0.#", CultureInfo.InvariantCulture) + "M";
        }

        return Math.Round(tokens / 1000m, MidpointRounding.AwayFromZero).ToString("0", CultureInfo.InvariantCulture) + "k";
    }
}
