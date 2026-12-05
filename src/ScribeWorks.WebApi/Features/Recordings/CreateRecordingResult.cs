using ScribeWorks.WebApi.Features.Recordings.Contracts;

namespace ScribeWorks.WebApi.Features.Recordings;

// What create returns: 201 for a new recording, 200 when the same source recording was already uploaded.
public record CreateRecordingResult(CreateRecordingResponse Response, bool IsNew)
{
    public int StatusCode => IsNew ? StatusCodes.Status201Created : StatusCodes.Status200OK;
}
