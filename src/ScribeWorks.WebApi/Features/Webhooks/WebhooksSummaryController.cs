using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Webhooks;

// The phone's Settings row (H3).
[Route("api/webhooks/summary")]
public class WebhooksSummaryController(IWebhookLists lists) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<WebhooksSummaryView>(StatusCodes.Status200OK)]
    public Task<WebhooksSummaryView> Get() => lists.SummaryAsync();
}
