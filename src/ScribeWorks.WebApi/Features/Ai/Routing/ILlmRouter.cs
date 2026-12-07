namespace ScribeWorks.WebApi.Features.Ai.Routing;

public interface ILlmRouter
{
    // Null = no model for this task (S17). overrideModel = a Regenerate pick: it becomes Primary, with no fallback; null when it
    // does not resolve.
    Task<TaskRoute?> RouteAsync(LlmTask task, ModelRef? overrideModel, CancellationToken cancellationToken);

    // Any enabled, not-gone model of a live provider; null otherwise.
    Task<RoutedModel?> ResolveAsync(ModelRef model, CancellationToken cancellationToken);
}
