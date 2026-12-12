namespace ScribeWorks.WebApi.Features.Ai.Setup;

// The phone's AI provider step (K6, D13): add the first provider, pick models for Clean-up and Summary, and save them.
public interface IQuickSetup
{
    Task<QuickSetupView> RunAsync(QuickSetupRequest request, CancellationToken cancellationToken);
}
