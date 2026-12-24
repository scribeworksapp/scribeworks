using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Ai.RecordingAi;

[Route("api/recordings/{id:guid}/ai")]
public class RecordingAiController(IRecordingAi recordingAi) : ApiControllerBase
{
    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpGet]
    [ProducesResponseType<RecordingAiView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<RecordingAiView> Get(Guid id) => recordingAi.GetAsync(id);
}
