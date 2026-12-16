using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Probes;

// Test-only routes that throw each domain exception, to prove the filter's status mapping.
[Route("api/probes")]
public class ExceptionProbeController : ApiControllerBase
{
    [HttpGet("unsupported-media-type")]
    public OkResult UnsupportedMediaType() => throw new UnsupportedMediaTypeException("audio/x-nope");

    [HttpGet("too-many-requests")]
    public OkResult TooManyRequests() => throw new TooManyRequestsException("slow down");

    [HttpGet("bad-request-field")]
    public OkResult BadRequestWithField() => throw new BadRequestException("A template needs a name.", "name");

    [HttpGet("conflict-body")]
    public OkResult ConflictWithBody() => throw new ConflictException("line_changed", new { error = "line_changed", currentText = "It now says this." });

    [HttpGet("bad-request-no-field")]
    public OkResult BadRequestWithoutField() => throw new BadRequestException("Not a thing.");

    [HttpGet("forbidden")]
    public OkResult Forbidden() => throw new ForbiddenException("owner_only");

    [HttpGet("gone")]
    public OkResult Gone() => throw new GoneException("invite_used");
}
