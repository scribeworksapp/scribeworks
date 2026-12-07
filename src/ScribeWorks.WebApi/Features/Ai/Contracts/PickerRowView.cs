namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>One model row of the picker (W10). Splits is true when the model is too small for a long recording.</summary>
public record PickerRowView(
    ModelRefView Ref,
    string Name,
    string Slug,
    string Provider,
    string Where,
    string ContextLabel,
    bool Splits,
    string InLabel,
    string OutLabel,
    string PerHourLabel);
