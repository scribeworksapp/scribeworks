namespace ScribeWorks.WebApi.Features.Ai.Labels;

/// <summary>"≈ per hour": what one recorded hour costs a task at a model's price. Summary uses 12,000 tokens in and 800 out; Clean-up 12,000 in and 12,000 out. The default task is estimated like Summary.</summary>
public static class PerHourEstimate
{
    /// <summary>The tokens one recorded hour takes for a task (default, summary or cleanup).</summary>
    public static (int Input, int Output) Tokens(string task) =>
        task == "cleanup" ? (12_000, 12_000) : (12_000, 800);

    /// <summary>The cost in dollars, or null when the model has no price.</summary>
    public static decimal? Usd(string task, decimal? inPerMillion, decimal? outPerMillion)
    {
        if (inPerMillion is null || outPerMillion is null)
        {
            return null;
        }

        var (input, output) = Tokens(task);
        return (input * inPerMillion.Value + output * outPerMillion.Value) / 1_000_000m;
    }

    /// <summary>The label: "free" for a local model, a cost, or "No price" for a model with none.</summary>
    public static string Label(string task, decimal? inPerMillion, decimal? outPerMillion, bool isLocal)
    {
        if (isLocal)
        {
            return MoneyLabels.FREE;
        }

        var usd = Usd(task, inPerMillion, outPerMillion);
        return usd is null ? "No price" : MoneyLabels.Cost(usd.Value);
    }
}
