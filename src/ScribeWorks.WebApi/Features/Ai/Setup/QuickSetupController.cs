using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Ai.Setup;

// The phone's AI provider step (K6, D13): add a provider and let the server pick models. Admins only.
[Route("api/settings/ai/quick-setup")]
[Authorize(Policy = AdminPolicy.NAME)]
public class QuickSetupController(IProviderStore providers) : ApiControllerBase
{
    private const string KIND_OPENROUTER = "openrouter";

    private const string KIND_LOCAL = "local";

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
        if ((await providers.ListAsync(cancellationToken)).Count > 0)
        {
            throw new ConflictException("already_set_up");
        }

#pragma warning disable S1135 // Planned stand-in: the TODO says what replaces it.
        // TODO: real picks replace these; the provider is added and the models come from its list (D21). Nothing is saved.
#pragma warning restore S1135
        var id = Guid.NewGuid();
        var name = request.Kind == KIND_OPENROUTER ? "OpenRouter" : "Model server";
        return new QuickSetupView(
            new QuickSetupProviderView(id, name),
            new QuickSetupPickView(id, "example/cleanup-model", "Example clean-up model"),
            new QuickSetupPickView(id, "example/summary-model", "Example summary model"));
    }
}
