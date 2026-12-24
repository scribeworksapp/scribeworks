using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Transcription.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Transcription.Options;

[Route("api/settings/transcription")]
[ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
public class TranscriptionOptionsController(ITranscriptionOptions options) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<TranscriptionOptionsView>(StatusCodes.Status200OK)]
    public Task<TranscriptionOptionsView> Get() => options.ViewAsync();

    [HttpPut("consent")]
    [ProducesResponseType<TranscriptionOptionsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    public Task<TranscriptionOptionsView> Consent(CloudSpeechConsentRequest request) => options.ConsentAsync(request.ProviderId);
}
