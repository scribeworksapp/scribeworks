using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Webhooks;

// The server's webhooks (H3). Admins only.
[Route("api/server-webhooks")]
[Authorize(Policy = AdminPolicy.NAME)]
public class ServerWebhooksController(IWebhookLists lists) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<ServerWebhooksPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<ServerWebhooksPageView> List() => lists.ServerAsync();
}
