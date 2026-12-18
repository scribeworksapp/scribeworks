namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>One row of Usage by task.</summary>
public record UsageTaskRowView(string Label, string Detail, string Where, string TokensLabel, string CostLabel, string? CallsLabel = null, string? AudioLabel = null);
