using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>One line of the Regenerate menu (W13).</summary>
public record RegenerateOptionView(ModelRefView Model, string Label, string SubLabel, string CostLabel, [param: PhoneValues("local", "cloud")] string Where);
