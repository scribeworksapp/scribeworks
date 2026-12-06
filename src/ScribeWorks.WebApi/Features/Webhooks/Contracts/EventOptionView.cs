namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>One event in the picker (H3). OffLabel and OffHint are set only when Available is false.</summary>
public record EventOptionView(
    string Type,
    string Description,
    bool Selected,
    bool Available,
    string? OffLabel,
    string? OffHint);
