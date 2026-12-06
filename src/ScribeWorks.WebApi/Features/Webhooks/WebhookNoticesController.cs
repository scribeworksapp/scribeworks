using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Webhooks;

// The banner notices for webhooks that were turned off (H5).
[Route("api/webhooks/notices")]
public class WebhookNoticesController(IWebhookNotices notices) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<NoticesView>(StatusCodes.Status200OK)]
    public Task<NoticesView> List() => notices.ListAsync();

    [HttpPost("{id:guid}/seen")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public Task<NoContentResult> Seen(Guid id) => NoContentAfter(notices.SeenAsync(id));
}
