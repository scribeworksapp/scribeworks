namespace ScribeWorks.WebApi.Features.Summaries.Llm;

// Chat completion and the model list, over the named HttpClient "llm". Every failure is an LlmFailureException.
public interface ILlmClient
{
    // The first choice's message text, with the usage the provider reported.
    Task<LlmReply> CompleteAsync(LlmEndpoint endpoint, IReadOnlyList<LlmMessage> messages, CancellationToken cancellationToken);

    // The model ids the endpoint lists.
    Task<IReadOnlyList<string>> ListModelsAsync(LlmEndpoint endpoint, CancellationToken cancellationToken);
}
