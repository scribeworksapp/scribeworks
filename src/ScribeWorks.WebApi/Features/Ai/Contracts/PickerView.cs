namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>GET /api/settings/ai/models (L4), admin only.</summary>
public record PickerView(
    string Title,
    string CurrentLabel,
    PickerCountsView Counts,
    IReadOnlyList<PickerGroupView> Groups,
    string ShowingLabel,
    int HiddenCount,
    string? HiddenReason);
