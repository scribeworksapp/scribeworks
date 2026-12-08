namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>A titled group of picker rows, local models first.</summary>
public record PickerGroupView(string Title, IReadOnlyList<PickerRowView> Rows);
