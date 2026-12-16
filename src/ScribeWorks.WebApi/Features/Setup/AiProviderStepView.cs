using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Setup;

// Reason is "configured" (a provider was added), "environment" (the SCRIBEWORKS_LLM_* variables set one) or null while it shows.
// ProviderName is the first provider's name once one exists.
public sealed record AiProviderStepView(bool Show, [param: PhoneValues("configured", "environment")] string? Reason, string? ProviderName);
