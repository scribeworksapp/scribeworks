using System.Globalization;

namespace ScribeWorks.WebApi.Features.Ai.Labels;

/// <summary>Money as the browser and phone show it. Formatted on the server only; the SPA and the phone never format money.</summary>
public static class MoneyLabels
{
    public const string FREE = "free";

    /// <summary>A cost: "free" for zero, three decimals under a dollar ("$0.016"), two from a dollar up ("$3.84"). Under a tenth of a cent it says "&lt;$0.001".</summary>
    public static string Cost(decimal usd)
    {
        if (usd == 0m)
        {
            return FREE;
        }

        if (usd < 0.0005m)
        {
            return "<$0.001";
        }

        return usd < 1m ? Format(usd, "0.000") : Format(usd, "0.00");
    }

    /// <summary>A cost to four decimals, for a single test call ("$0.0043").</summary>
    public static string Exact(decimal usd) => usd == 0m ? FREE : Format(usd, "0.0000");

    /// <summary>Credit left on a key ("$18.42 left").</summary>
    public static string Left(decimal usd) => Format(usd, "0.00") + " left";

    /// <summary>A price per million tokens: at least two decimals, a third only when it is not zero ("$0.075", "$0.20", "$1.00"). A null price shows "Free" for a model that runs locally and "No price" otherwise.</summary>
    public static string PerMillion(decimal? usd, bool isLocal)
    {
        if (usd is null)
        {
            return isLocal ? "Free" : "No price";
        }

        return usd == 0m ? "Free" : "$" + Math.Round(usd.Value, 3, MidpointRounding.AwayFromZero).ToString("0.00#", CultureInfo.InvariantCulture);
    }

    private static string Format(decimal usd, string format) =>
        "$" + Math.Round(usd, format.Length - 2, MidpointRounding.AwayFromZero).ToString(format, CultureInfo.InvariantCulture);
}
