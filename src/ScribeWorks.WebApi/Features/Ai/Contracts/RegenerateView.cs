namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>The Regenerate menu: the models a person may choose, and whether they may open the full picker (admins only, D13).</summary>
public record RegenerateView(IReadOnlyList<RegenerateOptionView> Options, bool CanPick);
