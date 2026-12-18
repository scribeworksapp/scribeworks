using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Transcription.Admin.Cloud;
using ScribeWorks.WebApi.Features.Transcription.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Transcription.Admin;

// Settings › Transcription (K7). Every write answers with the whole page.
[Route("api/admin/transcription")]
[Authorize(Policy = AdminPolicy.NAME)]
public class TranscriptionAdminController(ITranscriptionAdmin admin, ICloudSpeechAdmin cloud) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<TranscriptionAdminView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<TranscriptionAdminView> Get() => admin.PageAsync();

    [HttpPut("enabled")]
    [ProducesResponseType<TranscriptionAdminView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<TranscriptionAdminView> SetEnabled(SetTranscriptionEnabledRequest request) => Then(admin.SetEnabledAsync(request.Enabled));

    [HttpPost("local/{id}/download")]
    [ProducesResponseType<TranscriptionAdminView>(StatusCodes.Status202Accepted)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<ObjectResult> Download(string id) => StatusCode(StatusCodes.Status202Accepted, await Then(admin.StartDownloadAsync(id)));

    [HttpDelete("local/{id}")]
    [ProducesResponseType<TranscriptionAdminView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<TranscriptionAdminView> RemoveLocal(string id) => Then(admin.RemoveLocalAsync(id));

    [HttpPut("offer")]
    [ProducesResponseType<TranscriptionAdminView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<TranscriptionAdminView> Offer(OfferSpeechModelRequest request) => Then(admin.OfferAsync(request.Ref, request.Offered));

    [HttpPut("default")]
    [ProducesResponseType<TranscriptionAdminView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<TranscriptionAdminView> SetDefault(SetDefaultSpeechModelRequest request) => Then(admin.SetDefaultAsync(request.Ref));

    [HttpPut("cloud-allowed")]
    [ProducesResponseType<TranscriptionAdminView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<TranscriptionAdminView> SetCloudAllowed(SetCloudSpeechAllowedRequest request) => Then(cloud.SetAllowedAsync(request.Allowed));

    [HttpGet("cloud/available")]
    [ProducesResponseType<IReadOnlyList<AvailableCloudModelView>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<IReadOnlyList<AvailableCloudModelView>> Available([FromQuery] Guid providerId) => cloud.AvailableAsync(providerId);

    [HttpPost("cloud")]
    [ProducesResponseType<TranscriptionAdminView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<TranscriptionAdminView> AddCloud(AddCloudSpeechModelRequest request) => Then(cloud.AddAsync(request.ProviderId, request.ModelId));

    [HttpDelete("cloud")]
    [ProducesResponseType<TranscriptionAdminView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<TranscriptionAdminView> RemoveCloud([FromQuery(Name = "ref")] string modelRef) => Then(cloud.RemoveAsync(modelRef));

    // Every write ends with the page.
    private async Task<TranscriptionAdminView> Then(Task write)
    {
        await write;
        return await admin.PageAsync();
    }
}
