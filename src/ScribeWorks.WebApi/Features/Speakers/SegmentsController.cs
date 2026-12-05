using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Speakers;

[Route("api/recordings/{id:guid}/segments")]
public class SegmentsController(ISpeakerReplies replies, ISpeakerLines lines) : ApiControllerBase
{
    [HttpPost("move")]
    [ProducesResponseType<RecordingPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<RecordingPageView> Move(Guid id, MoveSegmentsRequest request)
        => replies.AfterAsync(id, lines.MoveAsync(id, request));

    [HttpPost("{index:int}/split")]
    [ProducesResponseType<RecordingPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<RecordingPageView> Split(Guid id, int index, SplitSegmentRequest request)
        => replies.AfterAsync(id, lines.SplitAsync(id, index, request));
}
