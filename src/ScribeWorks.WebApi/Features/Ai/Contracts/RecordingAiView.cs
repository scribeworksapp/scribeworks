namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>GET /api/recordings/{id}/ai (L5). Only the owner gets it.</summary>
public record RecordingAiView(IReadOnlyList<RecordingAiTaskView> Tasks, string? TotalLabel, string Footnote, RegenerateView Regenerate);
