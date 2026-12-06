using ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;

namespace ScribeWorks.WebApi.Features.SummaryTemplates;

// W15 Try it: runs a template once on one recording and saves nothing.
public interface ISummaryTryService
{
    Task<TryTemplateResponse> TryAsync(TryTemplateRequest request);
}
