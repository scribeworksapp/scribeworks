using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Ai.Setup;

// The phone's AI provider step (K6, D13): add a provider and let the server pick models. Admins only.
[Route("api/settings/ai/quick-setup")]
[Authorize(Policy = AdminPolicy.NAME)]
public class QuickSetupController(IQuickSetup quickSetup) : ApiControllerBase
{
    private const string KIND_OPENROUTER = QuickSetup.KIND_OPENROUTER;

    private const string KIND_LOCAL = QuickSetup.KIND_LOCAL;

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPost]
    [ProducesResponseType<QuickSetupView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<QuickSetupView> Post(QuickSetupRequest request, CancellationToken cancellationToken)
    {
        switch (request.Kind)
        {
            case KIND_OPENROUTER when string.IsNullOrWhiteSpace(request.ApiKey):
                throw new BadRequestException("key_refused", "apiKey");
            case KIND_LOCAL when !LlmSettings.IsHttpUrl(request.BaseUrl):
                throw new BadRequestException("unreachable", "baseUrl");
            case KIND_OPENROUTER or KIND_LOCAL:
                break;
            default:
                throw new BadRequestException("invalid_kind", "kind");
        }
        return await quickSetup.RunAsync(request, cancellationToken);
    }
}
