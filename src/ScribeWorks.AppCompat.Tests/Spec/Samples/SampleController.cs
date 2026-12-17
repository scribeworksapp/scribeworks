using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.AppCompat.Tests.Spec.Samples;

[ApiController]
[Route("api/sample")]
public class SampleController : ControllerBase
{
    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPost("limited")]
    public Task<PhoneValuesReply> Limited(LimitedRequest request) => throw new NotSupportedException();

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPost("nullable")]
    public Task<NoContentResult> Nullable(NullableRequest request) => throw new NotSupportedException();

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPost("marked")]
    public Task<NoContentResult> Marked(MarkedRequest request) => throw new NotSupportedException();

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPost("nested")]
    public Task<NoContentResult> Nested(NestedHolder request) => throw new NotSupportedException();

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [StreamedBody("audio/wav", "audio/ogg")]
    [HttpPut("audio")]
    public Task<NoContentResult> Audio() => throw new NotSupportedException();

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [Produces("audio/wav", "audio/ogg")]
    [ProducesResponseType<FileResult>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [HttpGet("audio")]
    public Task<FileStreamResult> GetAudio() => throw new NotSupportedException();

    [HttpGet("web-only")]
    public Task<string> WebOnly() => throw new NotSupportedException();

    [ApiExplorerSettings(GroupName = "other")]
    [HttpGet("other-group")]
    public Task<string> OtherGroup() => throw new NotSupportedException();
}
