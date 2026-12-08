namespace ScribeWorks.WebApi.Features.Ai.Routing;

// One job's worth of calls: every call of a run shares RunId (LlmCall.RunId).
public sealed record LlmRun(Guid RunId, Guid? RecordingId, LlmTask Task, LlmCallKind Kind, Guid? UserId);
