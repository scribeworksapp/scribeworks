namespace ScribeWorks.WebApi.Features.Summaries.Llm;

// A failed call to the model: a kind to branch on and a message in plain words that is safe to show a person. The message
// names the host and the problem, never the key or any transcript text. ProviderId is the endpoint's, when it has one.
public sealed record LlmFailure(LlmFailureKind Kind, string Message, Guid? ProviderId = null);
