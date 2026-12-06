namespace ScribeWorks.WebApi.Features.Summaries.Llm;

// How an LlmFailure travels out of ILlmClient, the engine and the detector. Its message is the failure's.
public sealed class LlmFailureException(LlmFailure failure, Exception? inner = null) : Exception(failure.Message, inner)
{
    public LlmFailure Failure { get; } = failure;
}
