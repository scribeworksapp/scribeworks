using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Corrections;

[Route("api/settings/improve-transcription")]
public class ImproveTranscriptionController(IImproveTranscription improve) : ApiControllerBase
{
    [HttpGet]
    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [ProducesResponseType<ImproveTranscriptionView>(StatusCodes.Status200OK)]
    public Task<ImproveTranscriptionView> Get() => improve.ViewAsync();

    [HttpPut]
    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [ProducesResponseType<ImproveTranscriptionView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<ImproveTranscriptionView> Put(SetImproveTranscriptionRequest request) => improve.SetAsync(request.Joined);
}
