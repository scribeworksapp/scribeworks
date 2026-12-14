using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Speakers;

[Route("api/speaker-names")]
public class SpeakerNamesController(ISpeakerNames names) : ApiControllerBase
{
    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpGet]
    [ProducesResponseType<SpeakerNamesView>(StatusCodes.Status200OK)]
    public Task<SpeakerNamesView> Suggest(string q = "") => names.SuggestAsync(q);
}
