using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Probes;

// Test-only routes that run SpeakerGuard the way a speaker command will, so its status codes are testable before one exists.
[Route("api/probes/speakers")]
public class SpeakersProbeController(ISpeakerGuard guard) : ApiControllerBase
{
    [HttpGet("{id:guid}/editable")]
    public async Task<OkResult> Editable(Guid id)
    {
        await guard.FindEditableAsync(id);
        return Ok();
    }

    [HttpGet("{id:guid}/found")]
    public async Task<OkResult> Found(Guid id)
    {
        await guard.FindAsync(id);
        return Ok();
    }
}
