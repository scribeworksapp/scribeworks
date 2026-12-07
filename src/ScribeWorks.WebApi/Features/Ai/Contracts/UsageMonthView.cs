namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>One bar of the Usage chart (W14). BarPct is 0 to 100.</summary>
public record UsageMonthView(string Month, string Label, string CostLabel, int BarPct, bool Selected);
