namespace ScribeWorks.WebApi.Features.Summaries.Llm;

// The resolved settings, read when asked (never cached across requests), so an admin's change applies to the next job.
public interface ILlmSettings
{
    Task<LlmSetup> GetAsync(CancellationToken cancellationToken);
}
