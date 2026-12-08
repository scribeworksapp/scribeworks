namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>PUT /api/settings/ai/tasks/{task} (L3). A null Model clears the task (the default applies); the default task needs one.</summary>
public record TaskModelRequest(ModelRefView? Model, ModelRefView? Fallback);
