namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>One line of the Regenerate menu (W13).</summary>
public record RegenerateOptionView(ModelRefView Model, string Label, string SubLabel, string CostLabel, string Where);
