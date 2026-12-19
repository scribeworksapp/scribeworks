using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Speakers;

[Route("api/recordings/{id:guid}/speakers")]
public class SpeakerIsMeController(ISpeakerReplies replies, ISpeakerIsMe isMe, ISpeakerUnmatching unmatching) : ApiControllerBase
{
    [HttpPost("{speakerId:guid}/me")]
    [ProducesResponseType<RecordingPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<RecordingPageView> Me(Guid id, Guid speakerId, IsMeRequest request)
        => replies.AfterAsync(id, isMe.SetAsync(id, speakerId, request.IsMe));

    [HttpPost("{speakerId:guid}/unmatch")]
    [ProducesResponseType<RecordingPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<RecordingPageView> Unmatch(Guid id, Guid speakerId)
        => replies.AfterAsync(id, unmatching.UnmatchAsync(id, speakerId));
}
