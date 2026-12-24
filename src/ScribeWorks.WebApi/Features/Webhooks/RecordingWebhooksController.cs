using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Webhooks;

// The "Send to webhooks" switch of one recording (H5).
[Route("api/recordings/{id:guid}/webhooks")]
public class RecordingWebhooksController(IRecordingWebhooks recordingWebhooks) : ApiControllerBase
{
    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPut]
    [ProducesResponseType<RecordingWebhooksView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<RecordingWebhooksView> Set(Guid id, SendToWebhooksRequest request) => recordingWebhooks.SetAsync(id, request.Send);
}
