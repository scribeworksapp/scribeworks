namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>One row of Usage by person (admins only).</summary>
public record UsagePersonRowView(string Name, int Recordings, string TokensLabel, string CostLabel, string? CallsLabel = null, string? AudioLabel = null);
