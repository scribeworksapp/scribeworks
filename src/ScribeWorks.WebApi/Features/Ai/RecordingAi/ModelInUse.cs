using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Features.Ai.RecordingAi;

// A model a task uses, and the part it plays there ("The Summary model", "The Clean-up fallback").
public sealed record ModelInUse(RoutedModel Model, string Role);
