using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Speakers;

[Route("api/recordings/{id:guid}/speakers")]
public class SpeakersController(ISpeakerReplies replies, ISpeakerNaming naming, ISpeakerMerging merging) : ApiControllerBase
{
    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPatch("{speakerId:guid}")]
    [ProducesResponseType<RecordingPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<RecordingPageView> Rename(Guid id, Guid speakerId, RenameSpeakerRequest request)
        => replies.AfterAsync(id, naming.RenameAsync(id, speakerId, request));

    [HttpPost("{speakerId:guid}/merge")]
    [ProducesResponseType<RecordingPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<RecordingPageView> Merge(Guid id, Guid speakerId, MergeSpeakerRequest request)
        => replies.AfterAsync(id, merging.MergeAsync(id, speakerId, request));

    [HttpPost("{speakerId:guid}/unmerge")]
    [ProducesResponseType<RecordingPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<RecordingPageView> Unmerge(Guid id, Guid speakerId)
        => replies.AfterAsync(id, merging.UnmergeAsync(id, speakerId));

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPost("identify")]
    [ProducesResponseType<RecordingPageView>(StatusCodes.Status202Accepted)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<AcceptedResult> Identify(Guid id, IdentifyRequest request)
        => Accepted(await replies.AfterIdentifyAsync(id, request));
}
